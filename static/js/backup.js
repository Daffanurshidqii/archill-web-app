/* ================================================================
   BACKUP.JS — ArsipKu (Archill)
   ================================================================
   Logika halaman Backup & Restore:
   - Muat riwayat backup dari /api/backup/riwayat
   - Trigger backup manual via /api/backup/manual
================================================================ */

document.addEventListener('DOMContentLoaded', function () {
  muatRiwayatBackup();
});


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
    muatRiwayatBackup(); // Refresh riwayat & status
  } catch (err) {
    showToast(err.message || 'Backup gagal', 'error');
  }
}