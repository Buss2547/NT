'use strict';

const { Store, hashPassword } = require('./store');

const newPassword = String(process.argv[2] || '').trim();
if (newPassword.length < 6 || newPassword.length > 128) {
  console.error('Usage: node src/reset-password.js <new_password_min_6_chars>');
  process.exit(1);
}

const store = new Store();
store.state.auth.passwordHash = hashPassword(newPassword);
store.state.auth.updatedAt = Date.now();
store.saveNow();

console.log(`[AdScreen] Password reset successfully for user "${store.state.auth.username}".`);
console.log('[AdScreen] Run "docker compose restart app" to apply immediately.');
