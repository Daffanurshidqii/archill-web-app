/* ================================================================
   RETENTION.JS — ArsipKu (Archill)
   ================================================================
   Logika halaman Retensi Arsip:
   - Ambil daftar retensi dari /api/retensi (dengan filter status)
   - Modal konfirmasi pemusnahan -> POST /api/arsip/<id>/musnahkan
================================================================ */

// Filter status retensi yang sedang aktif: 'semua', 'kritis', 'segera', 'aman'
let retFilterAktif = 'semua';

// ID arsip yang akan dimusnahkan (dipakai saat modal konfirmasi terbuka)
let arsipAkanMusnah = null;

document.addEventListener('DOMContentLoaded', function () {
  muatRetensi();
});


/* ----------------------------------------------------------------
   FILTER STATUS RETENSI
---------------------------------------------------------------- */

function setRetFilter(elChip, filter) {
  document.querySelectorAll('#page-retention .filter-chip').forEach(function (chip) {
    chip.classList.remove('active');
  });
  elChip.classList.add('active');

  retFilterAktif = filter;
  muatRetensi();
}


/* ----------------------------------------------------------------
   MUAT & RENDER DAFTAR RETENSI
---------------------------------------------------------------- */

async function muatRetensi() {
  const kontainer = document.getElementById('retention-list');

  try {
    const data = await apiFetch('/api/retensi?status=' + retFilterAktif);
    renderRetensi(data.data, kontainer);
  } catch (err) {
    showToast(err.message || 'Gagal memuat data retensi', 'error');
  }
}

function renderRetensi(daftar, kontainer) {
  if (!daftar.length) {
    kontainer.innerHTML = `
      <div class="empty-state">
        <i class="ti ti-clock"></i>
        <p>Tidak ada arsip dalam kategori ini</p>
      </div>`;
    return;
  }

  kontainer.innerHTML = daftar.map(function (r) {
    const persenBar = (r.sisa <= 0)
      ? 100
      : Math.min(100, Math.round((1 - r.sisa / 1825) * 100));

    const gaya = gayaRetensi(r.status, r.sisa);

    const tombolMusnah = (r.status !== 'aman')
      ? `<button class="btn btn-sm btn-danger" onclick="bukaKonfirmasiMusnah('${r.id}')">
           <i class="ti ti-trash"></i> Musnahkan
         </button>`
      : '';

    return `
      <div class="retention-item">
        <div class="retention-status-icon" style="background:${gaya.bgIkon}">
          <i class="${gaya.kelas}" style="color:${gaya.warna}"></i>
        </div>
        <div class="retention-info">
          <div class="retention-name">${r.id} — ${r.nama}</div>
          <div class="retention-date">${r.kat} · Dibuat: ${r.dibuat} · Musnah: ${r.musnah}</div>
        </div>
        <div class="retention-progress">
          <div class="progress-track">
            <div class="progress-fill" style="width:${persenBar}%; background:${gaya.warna}"></div>
          </div>
          <div class="progress-label" style="color:${gaya.warna}">${gaya.label}</div>
        </div>
        <div class="retention-actions">
          ${tombolMusnah}
          <button class="btn btn-sm btn-secondary"
            onclick="showToast('Detail ${r.id} dibuka', 'info')">
            <i class="ti ti-eye"></i>
          </button>
        </div>
      </div>`;
  }).join('');
}

/**
 * Tentukan warna, ikon, dan label sesuai status retensi.
 */
function gayaRetensi(status, sisaHari) {
  if (status === 'kritis') {
    return {
      kelas: 'ti ti-alert-triangle',
      bgIkon: '#FEE2E2',
      warna: '#DC2626',
      label: (sisaHari <= 0) ? 'Sudah kadaluarsa' : sisaHari + ' hari tersisa',
    };
  }
  if (status === 'segera') {
    return {
      kelas: 'ti ti-alert-circle',
      bgIkon: '#FEF3C7',
      warna: '#D97706',
      label: sisaHari + ' hari tersisa',
    };
  }
  const tahunSisa = Math.floor(sisaHari / 365);
  return {
    kelas: 'ti ti-circle-check',
    bgIkon: '#DCFCE7',
    warna: '#16A34A',
    label: (tahunSisa > 0) ? '±' + tahunSisa + ' tahun tersisa' : sisaHari + ' hari tersisa',
  };
}


/* ----------------------------------------------------------------
   MODAL KONFIRMASI PEMUSNAHAN
---------------------------------------------------------------- */

function bukaKonfirmasiMusnah(id) {
  arsipAkanMusnah = id;
  document.getElementById('musnahkan-id').textContent = id;
  openModal('modal-musnahkan');
}

async function konfirmasiMusnah() {
  if (!arsipAkanMusnah) return;

  try {
    await apiFetch('/api/arsip/' + encodeURIComponent(arsipAkanMusnah) + '/musnahkan', {
      method: 'POST',
    });

    closeModal('modal-musnahkan');
    showToast('Arsip ' + arsipAkanMusnah + ' berhasil dimusnahkan & tercatat di log', 'success');

    const idMusnah = arsipAkanMusnah;
    arsipAkanMusnah = null;

    muatRetensi(); // Refresh daftar
  } catch (err) {
    showToast(err.message || 'Gagal memusnahkan arsip', 'error');
  }
}