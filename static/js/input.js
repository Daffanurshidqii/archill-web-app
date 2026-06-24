/* ================================================================
   INPUT.JS — ArsipKu (Archill)
   ================================================================
   Logika halaman Input Arsip:
   - Drag & drop / pilih file
   - Generate nomor arsip otomatis (fetch ke /api/nomor-arsip)
   - Submit form (FormData) ke /api/arsip
================================================================ */

let fileTerpilih = null; // Menyimpan File object yang sedang dipilih

document.addEventListener('DOMContentLoaded', function () {
  // Set tanggal default = hari ini
  const elTanggal = document.getElementById('inp-tanggal');
  if (elTanggal && !elTanggal.value) {
    elTanggal.value = new Date().toISOString().slice(0, 10);
  }

  // Generate nomor arsip awal (kategori masih kosong -> prefix ARS)
  autoNomor();

  // Muat daftar "Baru Disimpan" terbaru
  muatArsipTerbaru();
});

/* ----------------------------------------------------------------
   NOMOR ARSIP OTOMATIS
---------------------------------------------------------------- */

async function autoNomor() {
  const kategori = document.getElementById('inp-kategori').value;
  try {
    const data = await apiFetch('/api/nomor-arsip?kategori=' + encodeURIComponent(kategori));
    document.getElementById('inp-nomor').value = data.nomor;
  } catch (err) {
    showToast('Gagal membuat nomor arsip otomatis', 'error');
  }
}

/* ----------------------------------------------------------------
   UPLOAD FILE — DRAG & DROP / PILIH FILE
---------------------------------------------------------------- */

function onFileSelect(event) {
  const file = event.target.files[0];
  if (!file) return;
  tampilkanPreviewFile(file);
}

function onDragOver(event) {
  event.preventDefault();
  document.getElementById('drop-zone').classList.add('dragover');
}

function onDragLeave() {
  document.getElementById('drop-zone').classList.remove('dragover');
}

function onDrop(event) {
  event.preventDefault();
  document.getElementById('drop-zone').classList.remove('dragover');

  const file = event.dataTransfer.files[0];
  if (!file) return;

  // Sinkronkan ke input file juga, supaya bisa diambil saat submit
  const dt = new DataTransfer();
  dt.items.add(file);
  document.getElementById('file-input').files = dt.files;

  tampilkanPreviewFile(file);
}

function tampilkanPreviewFile(file) {
  fileTerpilih = file;

  document.getElementById('fp-name').textContent = file.name;
  document.getElementById('fp-size').textContent = formatUkuranFile(file.size);

  const ikon = document.getElementById('fp-icon');
  ikon.className = file.name.toLowerCase().endsWith('.pdf')
    ? 'ti ti-file-type-pdf'
    : 'ti ti-file-text';

  document.getElementById('file-preview-wrap').style.display = 'block';
  document.getElementById('drop-zone').style.display = 'none';
}

function removeFile() {
  fileTerpilih = null;
  document.getElementById('file-preview-wrap').style.display = 'none';
  document.getElementById('drop-zone').style.display = 'block';
  document.getElementById('file-input').value = '';
}

/* ----------------------------------------------------------------
   SIMPAN ARSIP
---------------------------------------------------------------- */

async function simpanArsip() {
  const judul = document.getElementById('inp-judul').value.trim();
  const kategori = document.getElementById('inp-kategori').value;
  const jenis = document.getElementById('inp-jenis').value;
  const tanggal = document.getElementById('inp-tanggal').value;
  const pembuat = document.getElementById('inp-pembuat').value.trim();
  const retensi = document.getElementById('inp-retensi').value;
  const ket = document.getElementById('inp-ket').value.trim();
  const nomor = document.getElementById('inp-nomor').value;

  if (!judul || !kategori || !jenis || !tanggal || !pembuat) {
    showToast('Lengkapi semua field yang wajib diisi!', 'error');
    return;
  }

  // Susun FormData (mendukung file upload)
  const formData = new FormData();
  formData.append('judul', judul);
  formData.append('kategori', kategori);
  formData.append('jenis', jenis);
  formData.append('tanggal', tanggal);
  formData.append('pembuat', pembuat);
  formData.append('retensi', retensi);
  formData.append('keterangan', ket);
  formData.append('nomor', nomor);

  const fileInput = document.getElementById('file-input');
  if (fileInput.files[0]) {
    formData.append('file', fileInput.files[0]);
  }

  try {
    const data = await apiFetch('/api/arsip', {
      method: 'POST',
      body: formData,
    });

    tambahKeListBaruDisimpan(data.id, data.judul);

    showToast('Arsip ' + data.id + ' berhasil disimpan!', 'success');
    resetForm();
    autoNomor(); // Generate nomor berikutnya
  } catch (err) {
    showToast(err.message || 'Gagal menyimpan arsip', 'error');
  }
}

/**
 * Tambahkan entri baru di kotak "Baru Disimpan" (kolom kanan).
 */
function tambahKeListBaruDisimpan(id, judul) {
  const elRecent = document.getElementById('arsip-recent-list');
  if (!elRecent) return;

  const elBaru = document.createElement('div');
  elBaru.textContent = id + ' — ' + judul;
  elRecent.insertBefore(elBaru, elRecent.firstChild);

  if (elRecent.children.length > 5) {
    elRecent.removeChild(elRecent.lastChild);
  }
}

/**
 * Muat 5 arsip terbaru saat halaman dibuka, untuk mengisi "Baru Disimpan".
 */
async function muatArsipTerbaru() {
  const elRecent = document.getElementById('arsip-recent-list');
  if (!elRecent) return;

  try {
    const data = await apiFetch('/api/arsip?q=');
    elRecent.innerHTML = '';
    data.data.slice(0, 5).forEach(function (a) {
      const el = document.createElement('div');
      el.textContent = a.id + ' — ' + (a.judul || a.pembuat);
      elRecent.appendChild(el);
    });
  } catch (err) {
    // Diamkan saja kalau gagal, bukan hal kritis
  }
}

/* ----------------------------------------------------------------
   RESET FORM
---------------------------------------------------------------- */

function resetForm() {
  document.getElementById('inp-judul').value = '';
  document.getElementById('inp-kategori').value = '';
  document.getElementById('inp-jenis').value = '';
  document.getElementById('inp-pembuat').value = '';
  document.getElementById('inp-ket').value = '';
  document.getElementById('inp-tanggal').value = new Date().toISOString().slice(0, 10);
  document.getElementById('inp-retensi').value = '5 tahun';
  removeFile();
}