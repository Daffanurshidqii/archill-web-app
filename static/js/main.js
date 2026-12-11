/* ================================================================
   MAIN.JS — ArsipKu (Archill)
   ================================================================
   Helper umum yang dipakai di semua halaman:
   - Toast notifikasi
   - Modal (pop-up)
   - Wrapper fetch ke API Flask
   - Logout

   File ini harus dimuat (via <script>) di SETIAP halaman,
   sebelum file JS khusus halaman (dashboard.js, input.js, dst).
================================================================ */


/* ----------------------------------------------------------------
   FETCH WRAPPER
   Membungkus fetch() supaya:
   - otomatis kirim/terima JSON
   - kalau session habis (401), lempar ke halaman login
---------------------------------------------------------------- */

async function apiFetch(url, options = {}) {
  const opts = { ...options };

  // Kalau body adalah object biasa (bukan FormData), ubah jadi JSON
  if (opts.body && !(opts.body instanceof FormData)) {
    opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    opts.body = JSON.stringify(opts.body);
  }

  const res = await fetch(url, opts);

  if (res.status === 401) {
    // Sesi habis / belum login → kembali ke halaman login
    window.location.href = '/login';
    throw new Error('Belum login');
  }

  let data = null;
  try {
    data = await res.json();
  } catch (e) {
    data = null;
  }

  if (!res.ok) {
    const pesan = (data && data.error) ? data.error : 'Terjadi kesalahan pada server';
    throw new Error(pesan);
  }

  return data;
}


/* ----------------------------------------------------------------
   TOAST (NOTIFIKASI POJOK BAWAH KANAN)
---------------------------------------------------------------- */

let timerToast;

/**
 * Tampilkan notifikasi kecil di pojok kanan bawah.
 * @param {string} pesan - Teks yang ditampilkan
 * @param {string} tipe  - 'success' (hijau), 'error' (merah), 'warn' (kuning), atau 'info' (biru)
 */
function showToast(pesan, tipe) {
  tipe = tipe || 'info';

  const elToast = document.getElementById('toast');
  if (!elToast) return;

  elToast.className = '';

  const petaIkon = {
    success: 'ti-circle-check',
    error: 'ti-circle-x',
    warn: 'ti-alert-triangle',
    info: 'ti-info-circle',
  };
  const ikonKelas = petaIkon[tipe] || 'ti-info-circle';

  elToast.innerHTML = '<i class="ti ' + ikonKelas + '"></i> ' + pesan;

  if (tipe === 'success') elToast.classList.add('success');
  if (tipe === 'error') elToast.classList.add('error');
  if (tipe === 'warn') elToast.classList.add('warn');

  elToast.classList.add('show');

  clearTimeout(timerToast);
  timerToast = setTimeout(function () {
    elToast.classList.remove('show');
  }, 3000);
}


/* ----------------------------------------------------------------
   MODAL (POP-UP)
---------------------------------------------------------------- */

function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('show');
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('show');
}

// Klik di luar area modal (latar gelap) → tutup modal
document.querySelectorAll('.modal-overlay').forEach(function (overlay) {
  overlay.addEventListener('click', function (event) {
    if (event.target === overlay) {
      overlay.classList.remove('show');
    }
  });
});


/* ----------------------------------------------------------------
   LOGOUT
   Tombol "Keluar" di sidebar memanggil fungsi ini.
---------------------------------------------------------------- */

async function doLogout() {
  try {
    const data = await apiFetch('/api/logout', { method: 'POST' });
    window.location.href = data.redirect || '/login';
  } catch (e) {
    // Kalaupun gagal, tetap arahkan ke login
    window.location.href = '/login';
  }
}


/* ----------------------------------------------------------------
   INFO USER (klik nama di topbar)
---------------------------------------------------------------- */

function showUserInfo() {
  const nama = document.getElementById('top-name')?.textContent || '';
  const jabatan = document.getElementById('top-role')?.textContent || '';
  showToast('Login sebagai: ' + nama + ' (' + jabatan + ')', 'info');
}


/* ----------------------------------------------------------------
   FORMAT UKURAN FILE
   Contoh: 1048576 -> "1.0 MB"
   Dipakai di input.js
---------------------------------------------------------------- */

function formatUkuranFile(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}