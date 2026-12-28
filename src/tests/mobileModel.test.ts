import {readFileSync} from 'node:fs';
import {test,expect} from 'vitest';
import * as tf from '@tensorflow/tfjs';
import {IMAGENET_CLASSES} from '@tensorflow-models/mobilenet/dist/imagenet_classes';

test('packaged MobileNet weights produce distinct normalized predictions without networking',async()=>{
  const root='public/models/mobilenet/';
  const {modelTopology,weightsManifest}=JSON.parse(readFileSync(root+'model.json','utf8'));
  const weights=Buffer.concat(weightsManifest.flatMap(group=>group.paths.map(path=>readFileSync(root+path))));
  const model=await tf.loadLayersModel(tf.io.fromMemory({
    modelTopology,weightSpecs:weightsManifest.flatMap(group=>group.weights),
    weightData:Uint8Array.from(weights).buffer
  }));
  try {
    const results=tf.tidy(()=>{
      const input=tf.concat([tf.zeros([1,224,224,3]),tf.randomUniform([1,224,224,3],-1,1,'float32',47)]);
      return (model.predict(input) as tf.Tensor2D).arraySync();
    });
    expect(results[0]).toHaveLength(Object.keys(IMAGENET_CLASSES).length);
    for(const row of results) expect(row.reduce((a,b)=>a+b,0)).toBeCloseTo(1,4);
    expect(results[0]).not.toEqual(results[1]);
  } finally {model.dispose()}
},30000);
