/* ================================================================
   SEARCH.JS — ArsipKu (Archill)
   ================================================================
   Logika halaman Pencarian:
   - Cari arsip berdasarkan kata kunci + filter chip
   - Filter lanjutan via modal
   - Fetch ke /api/arsip dengan query params
================================================================ */

// Filter chip yang sedang aktif ('Semua', 'Resep', 'masuk', dst)
let filterAktif = 'Semua';

// Nilai filter lanjutan dari modal
let filterLanjutan = {
  dari: '',
  sampai: '',
  pembuat: '',
  jenis: '',
};

document.addEventListener('DOMContentLoaded', function () {
  doSearch();
});

/* ----------------------------------------------------------------
   PENCARIAN UTAMA
---------------------------------------------------------------- */

function openModal(id){
    document.getElementById(id).classList.add('show');
}

function closeModal(id){
    document.getElementById(id).classList.remove('show');
}

async function doSearch() {
  const kataKunci = document.getElementById('search-input').value.trim();

  const params = new URLSearchParams();
  if (kataKunci) params.set('q', kataKunci);

  // Terjemahkan filter chip menjadi parameter query
  if (filterAktif === 'masuk' || filterAktif === 'keluar') {
    params.set('jenis', filterAktif);
  } else if (filterAktif !== 'Semua') {
    params.set('kategori', filterAktif);
  }

  // Filter lanjutan dari modal
  
  if (filterLanjutan.dari) params.set('dari', filterLanjutan.dari);
  if (filterLanjutan.sampai) params.set('sampai', filterLanjutan.sampai);
  if (filterLanjutan.pembuat) params.set('pembuat', filterLanjutan.pembuat);
  if (filterLanjutan.jenis) params.set('jenis', filterLanjutan.jenis);

  try {
    const data = await apiFetch('/api/arsip?' + params.toString());

    const pesanHasil = kataKunci
      ? 'Menampilkan ' + data.total + ' hasil untuk "' + kataKunci + '"'
      : 'Menampilkan ' + Math.min(data.total, 20) + ' dari ' + data.total + ' arsip';
    document.getElementById('result-count').textContent = pesanHasil;

    tampilkanHasilPencarian(data.data);
  } catch (err) {
    showToast(err.message || 'Gagal memuat hasil pencarian', 'error');
  }
}

/* ----------------------------------------------------------------
   FILTER CHIP (kategori/jenis cepat)
---------------------------------------------------------------- */

function setFilter(elChip, filter) {
  document.querySelectorAll('#page-search .filter-chip').forEach(function (chip) {
    chip.classList.remove('active');
  });
  elChip.classList.add('active');

  filterAktif = filter;
  doSearch();
}

/* ----------------------------------------------------------------
   RENDER HASIL PENCARIAN
---------------------------------------------------------------- */

function tampilkanHasilPencarian(daftarArsip) {
  const kontainer = document.getElementById('result-list');

  if (!daftarArsip.length) {
    kontainer.innerHTML = `
      <div class="empty-state">
        <i class="ti ti-search"></i>
        <p>Tidak ada arsip yang ditemukan</p>
      </div>`;
    return;
  }

  kontainer.innerHTML = daftarArsip.map(function (arsip) {
    const labelJenis = arsip.jenis === 'masuk' ? 'Masuk' : 'Keluar';
    const urlFile = arsip.file_path ? '/uploads/' + arsip.file_path : null;
    const judulTampil = arsip.judul || arsip.ket || arsip.pembuat;

    return `
      <div class="result-item">
        <div class="result-file-icon">
          <i class="ti ti-file-text"></i>
        </div>
        <div class="result-body">
          <div class="result-title-text">${arsip.id} — ${judulTampil}</div>
          <div class="result-meta-row">
            <span class="result-meta-text">${arsip.tgl}</span>
            <span class="result-meta-text">·</span>
            <span class="result-meta-text">${arsip.kat}</span>
            <span class="result-meta-text">·</span>
            <span class="result-meta-text">${arsip.pembuat}</span>
            <span class="result-meta-text">·</span>
            <span class="badge badge-${arsip.jenis}">${labelJenis}</span>
          </div>
        </div>
        <div class="result-actions">
          <button class="btn-icon" title="Preview"
            onclick="previewArsip('${arsip.id}', ${urlFile ? `'${urlFile}'` : 'null'})">
            <i class="ti ti-eye"></i>
          </button>
          <button class="btn-icon" title="Download"
            onclick="downloadArsip(${urlFile ? `'${urlFile}'` : 'null'}, '${arsip.id}')">
            <i class="ti ti-download"></i>
          </button>
          <button class="btn-icon" title="Salin Nomor"
            onclick="salinNomor('${arsip.id}')">
            <i class="ti ti-copy"></i>
          </button>
        </div>
      </div>`;
  }).join('');
}

/* ----------------------------------------------------------------
   AKSI PADA HASIL: PREVIEW, DOWNLOAD, SALIN
---------------------------------------------------------------- */

function previewArsip(id, urlFile) {
  if (!urlFile) {
    showToast('Arsip ' + id + ' tidak memiliki file terlampir', 'warn');
    return;
  }
  window.open(urlFile, '_blank');
}

function downloadArsip(urlFile, id) {
  if (!urlFile) {
    showToast('Arsip ' + id + ' tidak memiliki file terlampir', 'warn');
    return;
  }
  const a = document.createElement('a');
  a.href = urlFile;
  a.download = '';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function salinNomor(id) {
  navigator.clipboard.writeText(id).then(function () {
    showToast('Nomor disalin: ' + id, 'success');
  }).catch(function () {
    showToast('Gagal menyalin nomor', 'error');
  });
}

/* ----------------------------------------------------------------
   MODAL: FILTER LANJUTAN
---------------------------------------------------------------- */

function openFilterModal() {
  openModal('modal-filter');
}

function applyFilter() {
  filterLanjutan.dari = document.getElementById('f-dari').value;
  filterLanjutan.sampai = document.getElementById('f-sampai').value;
  filterLanjutan.pembuat = document.getElementById('f-pembuat').value.trim();
  filterLanjutan.jenis = document.getElementById('f-jenis').value;

  closeModal('modal-filter');
  doSearch();
  showToast('Filter diterapkan', 'success');
}

function resetFilter() {

  document.getElementById('f-dari').value = '';
  document.getElementById('f-sampai').value = '';
  document.getElementById('f-pembuat').value = '';
  document.getElementById('f-jenis').value = '';

  filterLanjutan = {
    dari: '',
    sampai: '',
    pembuat: '',
    jenis: ''
  };

  closeModal('modal-filter');
  doSearch();

  showToast('Filter direset', 'success');
}