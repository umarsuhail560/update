type Chunk = {bytes: Uint8Array; codes: string[]};
const size = 256;

// The covariance transform is applied to the query once. Each reference
// stores its precomputed scale so we can reuse the existing byte vectors.
export function loadCategoryKernel(buffer: ArrayBuffer, chunks: Chunk[], classes: number) {
  const [version, base, total, checksum] = new Uint32Array(buffer, 0, 4);
  const expected = 16 + 4 * (size + size * size + 2 * total) + total + size * (total - base);
  if(version !== 1 || total < base || expected !== buffer.byteLength) throw Error('Invalid category model');
  let count = 0, hash = 0;
  for(const {codes,bytes} of chunks) {
    if(bytes.length !== codes.length * size) throw Error('Invalid gallery');
    count += codes.length;
    for(const code of codes) {
      for(let j=0;j<code.length;j++) hash = (Math.imul(hash,31)+code.charCodeAt(j))>>>0;
    }
  }
  if(count !== base || hash !== checksum) throw Error('Category index is out of date');
  let offset = 16;
  function floats(length:number) {
    const values = new Float32Array(buffer,offset,length);
    offset += length*4;
    return values;
  }
  const mean=floats(size), matrix=floats(size*size), scale=floats(total), factor=floats(total);
  const ids=new Uint8Array(buffer,offset,total);
  if(ids.some(id=>id>=classes)) throw Error('Invalid category ID');
  const blocks=[...chunks.map(chunk=>chunk.bytes),new Uint8Array(buffer,offset+total)];
  return (features: Float32Array) => {
    const norm=Math.hypot(...features);
    if(features.length!==size || !norm || !Number.isFinite(norm)) return null;
    const center=Float64Array.from(features,(v,i)=>v/norm-mean[i]);
    const query=new Float64Array(size);
    let squared=0, shift=0;
    for(let i=0;i<size;i++){
      let dot=0;
      for(let j=0;j<size;j++) dot+=matrix[i*size+j]*center[j];
      query[i]=dot;
      squared+=dot*center[i];
      shift+=dot*mean[i];
    }
    if(!(squared>0)) return null;
    const inverse=1/Math.sqrt(squared);
    const votes=new Float64Array(classes);
    let row=0,sum=0;
    for(const bytes of blocks){
      for(let start=0;start<bytes.length;start+=size,row++){
        let dot=0;
        for(let j=0;j<size;j++) dot+=query[j]*bytes[start+j];
        const score=(dot*factor[row]-shift*scale[row])*inverse;
        const vote=Math.exp(24*(score-1));
        votes[ids[row]]+=vote;
        sum+=vote;
      }
    }
    return sum>0 && Number.isFinite(sum) ? votes.map(v=>v/sum) : null;
  };
}
