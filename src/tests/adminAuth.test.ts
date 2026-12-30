import {expect,test,vi} from 'vitest';
vi.mock('../lib/firebase',()=>({auth:{currentUser:null},db:{}}));
import {isVerifiedAdmin,fetchAdminOverview,replyToUserFeedback} from '../services/feedbackService';
test('admin requires the configured verified identity',()=>{
 const email='umarsuhail560@gmail.com';
 expect(isVerifiedAdmin(null)).toBe(false);
 expect(isVerifiedAdmin({email,emailVerified:false})).toBe(false);
 expect(isVerifiedAdmin({email:'another@example.org',emailVerified:true})).toBe(false);
 expect(isVerifiedAdmin({email,emailVerified:true})).toBe(true);
});
test('signed out users cannot request admin data or send replies',async()=>{
 await expect(fetchAdminOverview()).rejects.toThrow('ADMIN_UNAUTHORIZED');
 await expect(replyToUserFeedback('sample','reply')).rejects.toThrow('ADMIN_UNAUTHORIZED');
});
