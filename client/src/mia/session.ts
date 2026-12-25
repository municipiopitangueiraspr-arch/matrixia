// Existing persistent sessions remain in localStorage until logout.
// New sessions stay in the current tab unless the user opts in.
let remember = false;
export function rememberLogin(value: boolean) { remember = value; }

export const authStorage = {
  getItem(key: string) {
    return sessionStorage.getItem(key) ?? localStorage.getItem(key);
  },
  setItem(key: string, value: string) {
    const persistent = remember || (sessionStorage.getItem(key) === null && localStorage.getItem(key) !== null);
    (persistent ? localStorage : sessionStorage).setItem(key, value);
    (persistent ? sessionStorage : localStorage).removeItem(key);
  },
  removeItem(key: string) {
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  }
};
