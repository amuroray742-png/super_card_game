if (location.pathname === '/admin' || location.pathname === '/admin/') {
  void import('./admin/start.ts')
} else {
  void import('./main.ts')
}
