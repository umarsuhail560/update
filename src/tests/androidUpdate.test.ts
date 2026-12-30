import {test,expect} from 'vitest';
import {androidUpdate} from '../lib/androidUpdate';
const entry={draft:false,tag_name:'v1.4.2-android-test',assets:[{name:'NutriScan.apk',state:'uploaded'}]};
test('only offers a newer Android APK with a completed upload',()=>{
  expect(androidUpdate([entry],'1.4.2')).toBeUndefined();
  expect(androidUpdate([{...entry,draft:true},{...entry,assets:[]},{...entry,tag_name:'v1.4.4-android-test/other'}],'1.4.1')).toBeUndefined();
});
test('pins downloads to the repository and compares versions numerically',()=>{
  const next=androidUpdate([entry,{...entry,tag_name:'v1.4.10-android-test'}],'1.4.1');
  expect(next.url).toBe('https://github.com/umarsuhail560/update/releases/download/v1.4.10-android-test/NutriScan.apk?download=1');
});
