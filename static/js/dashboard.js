/* ================================================================
   DASHBOARD.JS — ArsipKu (Archill)
   ================================================================
   Mengambil data ringkasan dari /api/dashboard dan menampilkannya
   ke kartu statistik, grafik tren, distribusi kategori,
   notifikasi retensi, dan log aktivitas.
================================================================ */

document.addEventListener('DOMContentLoaded', function () {
  muatDashboard();
});

async function muatDashboard() {
  try {
    const data = await apiFetch('/api/dashboard');

    isiStatistik(data);
    renderTrenUpload(data.tren_upload);
    renderDistribusiKategori(data.distribusi_kategori);
    renderNotifikasiRetensi(data.notifikasi_retensi);
    renderLogAktivitas(data.log_aktivitas);
  } catch (err) {
    showToast(err.message || 'Gagal memuat data dashboard', 'error');
  }
}


/* ----------------------------------------------------------------
   KARTU STATISTIK
---------------------------------------------------------------- */

function isiStatistik(data) {
  const elTotal = document.getElementById('stat-total-arsip');
  const elBulanIni = document.getElementById('stat-arsip-bulan-ini');
  const elMendekati = document.getElementById('stat-mendekati-retensi');
  const elKritis = document.getElementById('stat-kritis-info');
  const elBaru = document.getElementById('stat-baru-hari-ini');

  if (elTotal) elTotal.textContent = data.total_arsip.toLocaleString('id-ID');
  if (elBulanIni) elBulanIni.textContent = data.arsip_bulan_ini;
  if (elMendekati) elMendekati.textContent = data.mendekati_retensi;
  if (elKritis) elKritis.textContent = data.kritis_lt7 + ' kadaluarsa <7 hari';
  if (elBaru) elBaru.textContent = data.baru_hari_ini;
}


/* ----------------------------------------------------------------
   GRAFIK TREN UPLOAD (6 BULAN)
---------------------------------------------------------------- */

function renderTrenUpload(tren) {
  const kontainer = document.getElementById('chart-tren-upload');
  if (!kontainer) return;

  if (!tren || !tren.length) {
    kontainer.innerHTML = '<div class="empty-state"><p>Belum ada data upload</p></div>';
    return;
  }

  kontainer.innerHTML = tren.map(function (t, idx) {
    const isTerakhir = idx === tren.length - 1;
    const warna = isTerakhir ? 'background:var(--accent)' : '';
    return `
      <div class="chart-bar-wrap">
        <div class="chart-bar" style="height:${t.persen}%; ${warna}"></div>
        <div class="chart-label">${t.label}</div>
        <div class="chart-val">${t.jumlah}</div>
      </div>`;
  }).join('');
}


/* ----------------------------------------------------------------
   DISTRIBUSI KATEGORI
---------------------------------------------------------------- */

const WARNA_KATEGORI = {
  'Resep Dokter': 'var(--navy)',
  'Faktur Pembelian': 'var(--accent)',
  'Laporan Keuangan': '#8B5CF6',
  'Stok & Inventori': 'var(--success)',
};
const WARNA_DEFAULT = 'var(--warn)';

function renderDistribusiKategori(distribusi) {
  const kontainer = document.getElementById('dist-list');
  if (!kontainer) return;

  if (!distribusi || !distribusi.length) {
    kontainer.innerHTML = '<div class="empty-state"><p>Belum ada arsip</p></div>';
    return;
  }

  kontainer.innerHTML = distribusi.map(function (d) {
    const warna = WARNA_KATEGORI[d.kategori] || WARNA_DEFAULT;
    return `
      <div class="dist-item">
        <div class="dist-label"><span>${d.kategori}</span><span>${d.jumlah} (${d.persen}%)</span></div>
        <div class="progress-track"><div class="progress-fill" style="width:${d.persen}%; background:${warna}"></div></div>
      </div>`;
  }).join('');
}


/* ----------------------------------------------------------------
   NOTIFIKASI RETENSI
---------------------------------------------------------------- */

function renderNotifikasiRetensi(notifikasi) {
  const kontainer = document.getElementById('notif-list');
  if (!kontainer) return;

  if (!notifikasi || !notifikasi.length) {
    kontainer.innerHTML = `
      <div class="notif-item">
        <div class="notif-dot" style="background:#16A34A"></div>
        <div><div class="notif-text">Tidak ada arsip yang mendekati masa retensi</div></div>
      </div>`;
    return;
  }

  kontainer.innerHTML = notifikasi.map(function (n) {
    const warna = n.status === 'kritis' ? '#DC2626' : '#D97706';
    const teksSisa = n.sisa_hari <= 0
      ? '<strong style="color:var(--danger)">sudah kadaluarsa</strong>'
      : `<strong style="color:${warna}">${n.sisa_hari} hari lagi</strong>`;

    return `
      <div class="notif-item">
        <div class="notif-dot" style="background:${warna}"></div>
        <div>
          <div class="notif-text"><strong>${n.id}</strong> — ${n.kat} (${n.pembuat}) kadaluarsa ${teksSisa}</div>
        </div>
      </div>`;
  }).join('');
}


/* ----------------------------------------------------------------
   LOG AKTIVITAS TERBARU
---------------------------------------------------------------- */

const IKON_AKSI = {
  upload: { kelas: 'ti-upload', warna: 'var(--accent)' },
  lihat: { kelas: 'ti-eye', warna: 'var(--success)' },
  cari: { kelas: 'ti-search', warna: '#8B5CF6' },
  login: { kelas: 'ti-login', warna: 'var(--warn)' },
  musnah: { kelas: 'ti-trash', warna: 'var(--danger)' },
};

function renderLogAktivitas(logs) {
  const kontainer = document.getElementById('log-list');
  if (!kontainer) return;

  if (!logs || !logs.length) {
    kontainer.innerHTML = '<div class="empty-state"><p>Belum ada aktivitas</p></div>';
    return;
  }

  kontainer.innerHTML = logs.map(function (log) {
    const ikon = IKON_AKSI[log.aksi] || { kelas: 'ti-info-circle', warna: 'var(--text-muted)' };
    return `
      <div class="log-item">
        <div class="log-icon"><i class="ti ${ikon.kelas}" style="color:${ikon.warna}"></i></div>
        <div><div>${log.detail}</div><div class="log-time">${formatWaktuLog(log.waktu)}</div></div>
      </div>`;
  }).join('');
}

/**
 * Ubah "2026-06-13 14:32:00" jadi "Hari ini, 14.32 WIB" (sederhana).
 */
function formatWaktuLog(waktuStr) {
  const [tanggal, jam] = waktuStr.split(' ');
  const hariIni = new Date().toISOString().slice(0, 10);
  const jamFormat = jam.slice(0, 5).replace(':', '.');

  if (tanggal === hariIni) {
    return 'Hari ini, ' + jamFormat + ' WIB';
  }
  return tanggal + ', ' + jamFormat + ' WIB';
}