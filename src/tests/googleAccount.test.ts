import {beforeEach,expect,test,vi} from 'vitest';
const mock=vi.hoisted(()=>({
  platform:vi.fn(), choose:vi.fn(), credential:vi.fn(), signIn:vi.fn(),
  popup:vi.fn(),verify:vi.fn(),verifyPopup:vi.fn(),auth:{},provider:{}
}));
vi.mock('@capacitor/core',()=>({Capacitor:{getPlatform:mock.platform},registerPlugin:()=>({choose:mock.choose})}));
vi.mock('../lib/firebase',()=>({auth:mock.auth,googleProvider:mock.provider}));
vi.mock('firebase/auth',()=>({
  GoogleAuthProvider:{credential:mock.credential}, signInWithCredential:mock.signIn,
  signInWithPopup:mock.popup, reauthenticateWithCredential:mock.verify, reauthenticateWithPopup:mock.verifyPopup
}));
import {googleAccount} from '../lib/googleAccount';
beforeEach(()=>{
  vi.resetAllMocks();
  mock.platform.mockReturnValue('android');
  mock.choose.mockResolvedValue({idToken:'fixture'});
  mock.credential.mockReturnValue('credential');
});
test('Android sends the native credential to Firebase',async()=>{
  await googleAccount();
  expect(mock.credential).toHaveBeenCalledWith('fixture');
  expect(mock.signIn).toHaveBeenCalledWith(mock.auth,'credential');
  expect(mock.popup).not.toHaveBeenCalled();
});
test('cancellation never signs in',async()=>{
  mock.choose.mockRejectedValue({code:'google/canceled'});
  await expect(googleAccount()).rejects.toMatchObject({code:'google/canceled'});
  expect(mock.signIn).not.toHaveBeenCalled();
});
test('reauthentication preserves the current account',async()=>{
  const user={uid:'existing'} as import('firebase/auth').User;
  await googleAccount(user);
  expect(mock.verify).toHaveBeenCalledWith(user,'credential');
  expect(mock.signIn).not.toHaveBeenCalled();
});
test('website uses the Firebase popup',async()=>{
  mock.platform.mockReturnValue('web');
  await googleAccount();
  expect(mock.popup).toHaveBeenCalledWith(mock.auth,mock.provider);
  expect(mock.choose).not.toHaveBeenCalled();
});
