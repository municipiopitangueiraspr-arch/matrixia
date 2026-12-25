// @vitest-environment jsdom
import {it,expect,afterEach} from 'vitest';
import {authStorage as store, rememberLogin} from '../mia/session';
afterEach(()=>{sessionStorage.clear();localStorage.clear();rememberLogin(false)});
it('keeps default sign-in tab local',()=>{
 store.setItem('token','a');expect(localStorage.getItem('token')).toBeNull();expect(store.getItem('token')).toBe('a');
});
it('preserves opted-in sessions across refreshes and clears both on logout',()=>{
 rememberLogin(true);store.setItem('token','a');rememberLogin(false);store.setItem('token','b');
 expect(localStorage.getItem('token')).toBe('b');store.removeItem('token');expect(store.getItem('token')).toBeNull();
});
