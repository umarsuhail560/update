// One reader per scan so cancellation releases the WASM session immediately.
import {create} from './line-ocr/reader.mjs';

self.onmessage = async ({data}) => {
  try {
    const engine = await create();
    // The bundled reader creates temporary canvases for resizing ImageData.
    self.document = {createElement(name) {
      if (name !== 'canvas') throw Error('Unsupported image element');
      return new OffscreenCanvas(1,1);
    }};
    const {texts} = await engine.detect(data);
    self.postMessage({texts});
  } catch(error) {
    self.postMessage({error:String(error)});
  }
};
