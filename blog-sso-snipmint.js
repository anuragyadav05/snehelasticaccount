/* blog.snehelastic.com: "Login with SNEH Account" (same Firebase project as account.snehelastic.com) */

// 1) The button
document.getElementById('snehLogin')?.addEventListener('click', () => {
  location.href = 'https://account.snehelastic.com/?continue=' + encodeURIComponent(location.href) + '&from=blog';
});

// 2) On every page load of the blog: finish the sign-in if we came back with ?sneh_token=
//    (use the same Firebase `auth` object your blog already uses)
(async () => {
  const url = new URL(location.href), token = url.searchParams.get('sneh_token');
  if (!token) return;
  url.searchParams.delete('sneh_token');
  history.replaceState(null, '', url.pathname + url.search + url.hash);   // remove the token from the address bar
  try {
    await firebase.auth().signInWithCustomToken(token);                    // modular SDK: signInWithCustomToken(auth, token)
  } catch (e) { console.error(e); alert('Sign-in failed. Please try again.'); }
})();
