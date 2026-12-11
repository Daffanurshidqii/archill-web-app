/* ================================================================
   BACKUP.JS — ArsipKu (Archill)
   ================================================================
   Logika halaman Backup & Restore:
   - Muat riwayat backup dari /api/backup/riwayat
   - Trigger backup manual via /api/backup/manual
   - List file backup dari /api/backup/daftar-file
   - Restore data via /api/backup/restore
================================================================ */

// Simpan data file backup yang tersedia (agar bisa diakses saat restore)
let daftarBackupFile = [];

document.addEventListener('DOMContentLoaded', function () {
  cekBannerRestore();
  muatRiwayatBackup();
  muatDaftarFileBackup();
});


/* ----------------------------------------------------------------
   BANNER SUKSES RESTORE
   Muncul otomatis jika URL mengandung ?restored=1
---------------------------------------------------------------- */

function cekBannerRestore() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('restored') !== '1') return;

  const dari    = params.get('dari')    || '—';
  const jumlah  = params.get('jumlah') || '0';
  const waktu   = params.get('waktu')  || '—';

  const elBanner = document.getElementById('banner-restore');
  const elDetail = document.getElementById('banner-restore-detail');

  if (!elBanner || !elDetail) return;

  elDetail.innerHTML =
    `Data berhasil dipulihkan dari <strong>${dari}</strong><br>` +
    `${jumlah} file arsip dikembalikan &nbsp;·&nbsp; Waktu restore: ${waktu}`;

  elBanner.style.display = 'flex';

  // Bersihkan query param dari URL tanpa reload halaman
  const urlBersih = window.location.pathname;
  window.history.replaceState({}, '', urlBersih);
}

function tutupBannerRestore() {
  const el = document.getElementById('banner-restore');
  if (el) el.style.display = 'none';
}




/* ----------------------------------------------------------------
   RIWAYAT BACKUP
---------------------------------------------------------------- */

async function muatRiwayatBackup() {
  const tbody = document.getElementById('backup-history-body');
  if (!tbody) return;

  try {
    const data = await apiFetch('/api/backup/riwayat');
    renderRiwayatBackup(data.data, tbody);
    isiStatusTerakhir(data.data[0]);
  } catch (err) {
    showToast(err.message || 'Gagal memuat riwayat backup', 'error');
  }
}

function renderRiwayatBackup(daftar, tbody) {
  if (!daftar.length) {
    tbody.innerHTML = `
      <tr><td colspan="5" style="text-align:center; color:var(--text-muted)">
        Belum ada riwayat backup
      </td></tr>`;
    return;
  }

  tbody.innerHTML = daftar.map(function (b) {
    const badgeKelas = b.status === 'Berhasil' ? 'badge-masuk' : 'badge-warn';
    const ikon = b.status === 'Berhasil' ? 'ti-check' : 'ti-alert-circle';
    const waktuTampil = formatWaktuBackup(b.waktu);

    return `
      <tr>
        <td>${waktuTampil}</td>
        <td>${b.tipe}</td>
        <td>${b.ukuran || '—'}</td>
        <td>${b.tujuan || '—'}</td>
        <td><span class="badge ${badgeKelas}"><i class="ti ${ikon}"></i> ${b.status}</span></td>
      </tr>`;
  }).join('');
}

/**
 * Tampilkan info backup terakhir di kotak status atas.
 */
function isiStatusTerakhir(backupTerakhir) {
  const elJudul = document.getElementById('backup-status-title');
  const elDetail = document.getElementById('backup-status-detail');
  if (!elJudul || !elDetail) return;

  if (!backupTerakhir) {
    elJudul.textContent = 'Belum Ada Backup';
    elDetail.textContent = 'Lakukan backup manual untuk pertama kalinya';
    return;
  }

  elJudul.textContent = backupTerakhir.status === 'Berhasil'
    ? 'Backup Terakhir Berhasil'
    : 'Backup Terakhir Gagal';

  elDetail.textContent =
    formatWaktuBackup(backupTerakhir.waktu) + ' · ' +
    (backupTerakhir.ukuran || '—') + ' · ' +
    (backupTerakhir.tujuan || '—');
}

/**
 * Ubah "2026-06-13 23:00:00" jadi "13 Jun 2026, 23.00 WIB"
 */
function formatWaktuBackup(waktuStr) {
  const bulanNama = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const [tanggal, jam] = waktuStr.split(' ');
  const [tahun, bulan, hari] = tanggal.split('-');
  const jamFormat = jam.slice(0, 5).replace(':', '.');
  return `${parseInt(hari)} ${bulanNama[parseInt(bulan) - 1]} ${tahun}, ${jamFormat} WIB`;
}


/* ----------------------------------------------------------------
   BACKUP MANUAL
---------------------------------------------------------------- */

async function doManualBackup() {
  showToast('Backup manual sedang berjalan...', 'info');

  try {
    const data = await apiFetch('/api/backup/manual', { method: 'POST' });
    showToast('Backup berhasil! ' + data.ukuran + ' tersimpan', 'success');
    muatRiwayatBackup();    // Refresh riwayat & status
    muatDaftarFileBackup(); // Refresh dropdown restore
  } catch (err) {
    showToast(err.message || 'Backup gagal', 'error');
  }
}


/* ----------------------------------------------------------------
   RESTORE — MUAT DAFTAR FILE
---------------------------------------------------------------- */

async function muatDaftarFileBackup() {
  const elSelect = document.getElementById('restore-select');
  if (!elSelect) return;

  try {
    const data = await apiFetch('/api/backup/daftar-file');
    daftarBackupFile = data.data;
    renderSelectBackup(daftarBackupFile, elSelect);
  } catch (err) {
    elSelect.innerHTML = '<option value="">Gagal memuat daftar backup</option>';
  }
}

function renderSelectBackup(daftar, elSelect) {
  if (!daftar.length) {
    elSelect.innerHTML = '<option value="">— Belum ada file backup tersedia —</option>';
    return;
  }

  elSelect.innerHTML =
    '<option value="">— Pilih file backup —</option>' +
    daftar.map(function (b) {
      return `<option value="${b.nama}">${b.nama} &nbsp;·&nbsp; ${b.ukuran} &nbsp;·&nbsp; ${formatWaktuBackup(b.waktu)}</option>`;
    }).join('');
}


/* ----------------------------------------------------------------
   RESTORE — TAMPILKAN INFO SAAT FILE DIPILIH
---------------------------------------------------------------- */

function onPilihBackup() {
  const elSelect = document.getElementById('restore-select');
  const elInfo   = document.getElementById('restore-info');
  const elBtn    = document.getElementById('btn-restore');

  const namaFile = elSelect.value;

  if (!namaFile) {
    elInfo.style.display = 'none';
    elBtn.style.display  = 'none';
    return;
  }

  // Cari data file yang dipilih
  const fileData = daftarBackupFile.find(function (b) { return b.nama === namaFile; });
  if (!fileData) return;

  // Isi kotak info
  document.getElementById('ri-db').textContent =
    fileData.ada_db ? '✔ Tersedia' : '✘ Tidak ada';
  document.getElementById('ri-files').textContent =
    fileData.jumlah_file_upload + ' file arsip';
  document.getElementById('ri-waktu').textContent =
    formatWaktuBackup(fileData.waktu);
  document.getElementById('ri-ukuran').textContent =
    fileData.ukuran;

  elInfo.style.display = 'block';
  elBtn.style.display  = 'block';
}


/* ----------------------------------------------------------------
   RESTORE — KONFIRMASI & EKSEKUSI
---------------------------------------------------------------- */

function bukaModalRestore() {
  const namaFile = document.getElementById('restore-select').value;
  if (!namaFile) {
    showToast('Pilih file backup terlebih dahulu', 'warn');
    return;
  }

  document.getElementById('modal-restore-nama').textContent = namaFile;
  openModal('modal-restore');
}

async function eksekusiRestore() {
  const namaFile = document.getElementById('restore-select').value;
  if (!namaFile) return;

  // Nonaktifkan tombol supaya tidak diklik dua kali
  const elBtn = document.getElementById('btn-konfirmasi-restore');
  elBtn.disabled = true;
  elBtn.innerHTML = '<i class="ti ti-loader"></i> Sedang merestore...';

  try {
    const data = await apiFetch('/api/backup/restore', {
      method: 'POST',
      body: { nama_file: namaFile },
    });

    closeModal('modal-restore');

    // Redirect ke halaman backup dengan flag restored di URL
    // supaya banner konfirmasi bisa muncul setelah reload
    const waktuRestore = new Date().toLocaleString('id-ID', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: false
    });
    const params = new URLSearchParams({
      restored: '1',
      dari: namaFile,
      jumlah: data.jumlah_file,
      waktu: waktuRestore,
    });
    window.location.href = '/backup?' + params.toString();

  } catch (err) {
    closeModal('modal-restore');
    showToast(err.message || 'Restore gagal', 'error');

    // Aktifkan kembali tombol
    elBtn.disabled = false;
    elBtn.innerHTML = '<i class="ti ti-history"></i> Ya, Restore Sekarang';
  }
}