import {Capacitor,registerPlugin} from '@capacitor/core';
import {GoogleAuthProvider,signInWithCredential,signInWithPopup,reauthenticateWithCredential,reauthenticateWithPopup,type User} from 'firebase/auth';
import {auth,googleProvider} from './firebase';

const chooser=registerPlugin<{choose():Promise<{idToken:string}>}>('GoogleAccount');

export async function googleAccount(user?:User) {
  if(Capacitor.getPlatform()==='android'){
    const {idToken}=await chooser.choose();
    if(!idToken)throw new Error('No Google credential received.');
    const credential=GoogleAuthProvider.credential(idToken);
    if(user)await reauthenticateWithCredential(user,credential);
    else await signInWithCredential(auth,credential);
  }else if(user){
    await reauthenticateWithPopup(user,googleProvider);
  }else{
    await signInWithPopup(auth,googleProvider);
  }
}
