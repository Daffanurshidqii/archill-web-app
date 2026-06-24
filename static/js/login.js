/* ================================================================
   LOGIN.JS — ArsipKu (Archill)
   ================================================================
   Logika untuk halaman login (login.html).
   Mengirim username & password ke /api/login.
================================================================ */

/**
 * Dipanggil saat tombol "Masuk" diklik.
 */
async function doLogin() {
  const inputUser = document.getElementById('login-user').value.trim();
  const inputPass = document.getElementById('login-pass').value.trim();

  if (!inputUser || !inputPass) {
    tampilkanErrorLogin('Username dan password wajib diisi.');
    return;
  }

  try {
    const data = await apiFetch('/api/login', {
      method: 'POST',
      body: { username: inputUser, password: inputPass },
    });

    // Login berhasil → arahkan ke dashboard
    window.location.href = data.redirect || '/';
  } catch (err) {
    tampilkanErrorLogin(err.message || 'Username atau password salah. Coba lagi.');
  }
}

/**
 * Tampilkan pesan error di bawah form login.
 * Pesan akan hilang otomatis setelah 3 detik.
 */
function tampilkanErrorLogin(pesan) {
  const elError = document.getElementById('auth-error');
  document.getElementById('auth-error-msg').textContent = pesan;
  elError.style.display = 'flex';
  setTimeout(() => {
    elError.style.display = 'none';
  }, 3000);
}


/* ----------------------------------------------------------------
   INISIALISASI
---------------------------------------------------------------- */

document.getElementById('login-user').addEventListener('keydown', function (e) {
  if (e.key === 'Enter') {
    document.getElementById('login-pass').focus();
  }
});

document.getElementById('login-pass').addEventListener('keydown', function (e) {
  if (e.key === 'Enter') {
    doLogin();
  }
});