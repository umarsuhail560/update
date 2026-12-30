type Prediction = { className: string; probability: number };

const devices = /\b(laptop|notebook computer|desktop computer|screen|monitor|keyboard|mouse|television|remote control|cellular telephone|projector|printer|web site|computer mouse)\b/i;
const objects = /\b(car wheel|sports car|bicycle|motor scooter|running shoe|sneaker|backpack|sofa|desk|office chair|bookcase|toilet seat|tabby|retriever|german shepherd)\b/i;
const interfaceText = /\b(?:taskbar|sign in|new tab|file explorer|address bar|https?|localhost|settings|windows|chrome|browser|github|search|download|www|javascript|password|log in)\b/gi;

export function packageWarning(predictions: Prediction[], text: string, nutrients: number, ingredients: number) {
  const mass = (pattern: RegExp) => predictions.reduce((sum,p)=>sum+(pattern.test(p.className)?p.probability:0),0);
  const ui = new Set(text.toLowerCase().replace(/(?:https?:\/\/|www\.)\S+/g, ' ').match(interfaceText) ?? []).size;
  const screen = mass(devices);
  if (screen >= .45 || (screen >= .08 && ui >= 1) || ui >= 3)
    return 'This looks like a screen or electronic device. Photograph the food package directly or scan its barcode.';
  if (nutrients >= 3 || ingredients >= 3) return null;
  if (screen >= .16 || ui >= 2 || mass(objects) >= .32)
    return 'No food package detected. Fill the frame with the product name, nutrition label or barcode.';
  return null;
}
