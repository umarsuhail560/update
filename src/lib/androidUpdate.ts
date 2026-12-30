export const feed = 'https://api.github.com/repos/umarsuhail560/update/releases';
export const releases = 'https://github.com/umarsuhail560/update/releases';

type Entry = {draft:boolean; tag_name:string; body?:string; assets:{name:string; state:string}[]};
function compare(a:string,b:string){
  const right=b.split('.').map(Number);
  for(const [index,value] of a.split('.').entries()){
    const delta=Number(value)-right[index];
    if(delta) return delta;
  }
  return 0;
}

export function androidUpdate(entries:Entry[], installed:string){
  if(!Array.isArray(entries)) throw Error('Invalid update feed');
  const candidates=entries.flatMap(entry=>{
    const version=/^v(\d{1,5}\.\d{1,5}\.\d{1,5})-android-test$/.exec(entry.tag_name)?.[1];
    if(entry.draft || !version || compare(version,installed)<=0 ||
       !entry.assets?.some(a=>a.name==='NutriScan.apk' && a.state==='uploaded')) return [];
    return [{
      version,
      notes:[entry.body?.trim().slice(0,800) || 'Android test update'],
      url:releases+'/download/v'+version+'-android-test/NutriScan.apk?download=1'
    }];
  });
  return candidates.sort((a,b)=>compare(b.version,a.version))[0];
}
