"""
================================================================
APP.PY — Archill, Apotek Berkah Jaya
================================================================
Backend Flask. Menyediakan:
- Login session sederhana (1 akun admin, dari config di bawah)
- API untuk dashboard, input arsip, pencarian, retensi, backup
- Penyimpanan file upload ke folder lokal (static/uploads)
- Metadata arsip & log aktivitas disimpan di SQLite (archill.db)

CARA MENJALANKAN:
    pip install flask
    python app.py
Lalu buka http://127.0.0.1:5000
================================================================
"""

import os
import sqlite3
from datetime import datetime, date
from functools import wraps
import zipfile
import shutil
from pathlib import Path

from flask import (
    Flask, render_template, request, redirect, url_for,
    session, jsonify, send_from_directory, flash
)
from werkzeug.utils import secure_filename


# ================================================================
# 1. KONFIGURASI
# ================================================================

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DB_PATH = os.path.join(BASE_DIR, 'archill.db')
UPLOAD_FOLDER = os.path.join(BASE_DIR, 'static', 'uploads')
ALLOWED_EXTENSIONS = {'pdf', 'jpg', 'jpeg', 'png', 'docx'}
MAX_CONTENT_LENGTH = 20 * 1024 * 1024  # 20 MB

# ⭐ AKUN LOGIN — ganti di sini
AKUN = {
    'username': 'admin',
    'password': 'berkah2026',
    'nama': 'Admin ArsipKu',
    'inisial': 'AK',
    'jabatan': 'Administrator',
}

# Peta kategori -> prefix nomor arsip
PREFIX_KATEGORI = {
    'Resep Dokter': 'RES',
    'Faktur Pembelian': 'FAK',
    'Laporan Keuangan': 'LAP',
    'Stok & Inventori': 'STK',
    'Dokumen Izin': 'IZN',
    'Data Pelanggan': 'DAT',
}

# Peta periode retensi -> jumlah hari
RETENSI_HARI = {
    '1 tahun': 365,
    '2 tahun': 730,
    '5 tahun': 1825,
    '10 tahun': 3650,
    'Permanen': None,  # tidak pernah kadaluarsa
}


app = Flask(__name__)
app.secret_key = 'ganti-dengan-secret-key-yang-acak-dan-rahasia'
app.config['MAX_CONTENT_LENGTH'] = MAX_CONTENT_LENGTH

os.makedirs(UPLOAD_FOLDER, exist_ok=True)


# ================================================================
# 2. DATABASE — KONEKSI & SKEMA
# ================================================================

def get_db():
    """Buka koneksi ke database SQLite untuk request ini."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row  # Supaya bisa akses kolom by name
    return conn


def init_db():
    """Buat tabel-tabel jika belum ada. Dipanggil sekali saat startup."""
    conn = get_db()
    cur = conn.cursor()

    # Tabel utama: metadata arsip
    cur.execute('''
        CREATE TABLE IF NOT EXISTS arsip (
            id            TEXT PRIMARY KEY,   -- contoh: RES-2026-050
            judul         TEXT NOT NULL DEFAULT '', -- judul/nama arsip
            kategori      TEXT NOT NULL,
            jenis         TEXT NOT NULL,      -- 'masuk' / 'keluar'
            tanggal       TEXT NOT NULL,      -- format YYYY-MM-DD
            pembuat       TEXT NOT NULL,
            retensi       TEXT NOT NULL,      -- '5 tahun', 'Permanen', dst
            keterangan    TEXT,
            nama_file     TEXT,               -- nama file asli
            file_path     TEXT,               -- nama file di server (unik)
            tgl_musnah    TEXT,               -- tanggal kadaluarsa, NULL = permanen
            status_musnah TEXT DEFAULT 'aktif', -- 'aktif' / 'musnah'
            dibuat_pada   TEXT NOT NULL
        )
    ''')

    # Migrasi: kalau tabel arsip sudah ada dari versi lama (belum punya
    # kolom 'judul'), tambahkan kolomnya supaya data lama tidak hilang.
    cur.execute("PRAGMA table_info(arsip)")
    kolom_arsip = [r[1] for r in cur.fetchall()]
    if 'judul' not in kolom_arsip:
        cur.execute("ALTER TABLE arsip ADD COLUMN judul TEXT NOT NULL DEFAULT ''")

    # Tabel: penghitung nomor urut per prefix kategori
    cur.execute('''
        CREATE TABLE IF NOT EXISTS nomor_urut (
            prefix TEXT PRIMARY KEY,
            urut   INTEGER NOT NULL
        )
    ''')

    # Tabel: log aktivitas
    cur.execute('''
        CREATE TABLE IF NOT EXISTS log_aktivitas (
            id        INTEGER PRIMARY KEY AUTOINCREMENT,
            aksi      TEXT NOT NULL,   -- 'upload', 'lihat', 'cari', 'login', 'musnah'
            detail    TEXT,
            waktu     TEXT NOT NULL
        )
    ''')

    # Tabel: riwayat backup
    cur.execute('''
        CREATE TABLE IF NOT EXISTS backup_log (
            id      INTEGER PRIMARY KEY AUTOINCREMENT,
            tipe    TEXT NOT NULL,   -- 'Otomatis' / 'Manual'
            ukuran  TEXT,
            tujuan  TEXT,
            status  TEXT,            -- 'Berhasil' / 'Gagal'
            waktu   TEXT NOT NULL
        )
    ''')

    # Isi nilai awal nomor urut kalau tabel masih kosong
    for prefix, urut in [('RES', 50), ('FAK', 13), ('LAP', 4),
                          ('STK', 8), ('IZN', 2), ('DAT', 3), ('ARS', 1)]:
        cur.execute(
            'INSERT OR IGNORE INTO nomor_urut (prefix, urut) VALUES (?, ?)',
            (prefix, urut)
        )

    conn.commit()
    conn.close()


# ================================================================
# 3. HELPER / FUNGSI BANTUAN
# ================================================================

def login_required(view_func):
    """Decorator: halaman/endpoint hanya bisa diakses kalau sudah login."""
    @wraps(view_func)
    def wrapped(*args, **kwargs):
        if not session.get('logged_in'):
            if request.path.startswith('/api/'):
                return jsonify({'error': 'Belum login'}), 401
            return redirect(url_for('login_page'))
        return view_func(*args, **kwargs)
    return wrapped


def allowed_file(filename):
    return '.' in filename and \
        filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS


def format_tanggal_indo(tgl_iso):
    """'2026-05-12' -> '12 Mei 2026'"""
    bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
             'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
    d = datetime.strptime(tgl_iso, '%Y-%m-%d')
    return f'{d.day} {bulan[d.month - 1]} {d.year}'


def hitung_tgl_musnah(tgl_iso, retensi):
    """Hitung tanggal kadaluarsa berdasarkan tanggal dokumen + periode retensi."""
    hari = RETENSI_HARI.get(retensi)
    if hari is None:
        return None  # Permanen
    d = datetime.strptime(tgl_iso, '%Y-%m-%d')
    from datetime import timedelta
    musnah = d + timedelta(days=hari)
    return musnah.strftime('%Y-%m-%d')


def status_retensi(tgl_musnah_iso):
    """Tentukan status retensi: 'kritis', 'segera', atau 'aman'. Return (status, sisa_hari)."""
    if tgl_musnah_iso is None:
        return 'aman', 999999  # Permanen dianggap sangat aman
    musnah = datetime.strptime(tgl_musnah_iso, '%Y-%m-%d').date()
    sisa = (musnah - date.today()).days
    if sisa < 7:
        return 'kritis', sisa
    if sisa <= 30:
        return 'segera', sisa
    return 'aman', sisa


def catat_log(aksi, detail):
    conn = get_db()
    conn.execute(
        'INSERT INTO log_aktivitas (aksi, detail, waktu) VALUES (?, ?, ?)',
        (aksi, detail, datetime.now().strftime('%Y-%m-%d %H:%M:%S'))
    )
    conn.commit()
    conn.close()


def arsip_row_to_dict(row):
    """Ubah row SQLite arsip menjadi dict siap dikirim sebagai JSON."""
    status, sisa = status_retensi(row['tgl_musnah'])
    return {
        'id': row['id'],
        'judul': row['judul'] or '',
        'kat': row['kategori'],
        'jenis': row['jenis'],
        'tgl': format_tanggal_indo(row['tanggal']),
        'tgl_iso': row['tanggal'],
        'pembuat': row['pembuat'],
        'retensi': row['retensi'],
        'ket': row['keterangan'] or '',
        'nama_file': row['nama_file'],
        'file_path': row['file_path'],
        'tgl_musnah': row['tgl_musnah'],
        'status_retensi': status,
        'sisa_hari': sisa,
        'status_musnah': row['status_musnah'],
    }


# ================================================================
# 4. ROUTES — HALAMAN (render template)
# ================================================================

@app.route('/login')
def login_page():
    if session.get('logged_in'):
        return redirect(url_for('dashboard_page'))
    return render_template('login.html')


@app.route('/')
@login_required
def dashboard_page():
    return render_template('dashboard.html', akun=AKUN)


@app.route('/input')
@login_required
def input_page():
    return render_template('input.html', akun=AKUN)


@app.route('/search')
@login_required
def search_page():
    return render_template('search.html', akun=AKUN)


@app.route('/retention')
@login_required
def retention_page():
    return render_template('retention.html', akun=AKUN)


@app.route('/backup')
@login_required
def backup_page():
    return render_template('backup.html', akun=AKUN)


# ================================================================
# 5. ROUTES — AUTH (login/logout)
# ================================================================

@app.route('/api/login', methods=['POST'])
def api_login():
    data = request.get_json(silent=True) or request.form
    username = (data.get('username') or '').strip()
    password = (data.get('password') or '').strip()

    if username != AKUN['username'] or password != AKUN['password']:
        return jsonify({'error': 'Username atau password salah. Coba lagi.'}), 401

    session['logged_in'] = True
    catat_log('login', f"{AKUN['nama']} login ke sistem")

    return jsonify({
        'success': True,
        'nama': AKUN['nama'],
        'inisial': AKUN['inisial'],
        'jabatan': AKUN['jabatan'],
        'redirect': url_for('dashboard_page'),
    })


@app.route('/api/logout', methods=['POST'])
@login_required
def api_logout():
    session.clear()
    return jsonify({'success': True, 'redirect': url_for('login_page')})


# ================================================================
# 6. ROUTES — DASHBOARD
# ================================================================

@app.route('/api/dashboard')
@login_required
def api_dashboard():
    conn = get_db()

    total_arsip = conn.execute(
        "SELECT COUNT(*) c FROM arsip WHERE status_musnah='aktif'"
    ).fetchone()['c']

    bulan_ini = datetime.now().strftime('%Y-%m')
    arsip_bulan_ini = conn.execute(
        "SELECT COUNT(*) c FROM arsip WHERE tanggal LIKE ? AND status_musnah='aktif'",
        (bulan_ini + '%',)
    ).fetchone()['c']

    # Hitung distribusi kategori
    rows_kategori = conn.execute('''
        SELECT kategori, COUNT(*) jumlah FROM arsip
        WHERE status_musnah='aktif'
        GROUP BY kategori ORDER BY jumlah DESC
    ''').fetchall()
    distribusi = []
    for r in rows_kategori:
        persen = round((r['jumlah'] / total_arsip) * 100) if total_arsip else 0
        distribusi.append({'kategori': r['kategori'], 'jumlah': r['jumlah'], 'persen': persen})

    # Hitung mendekati retensi (kritis + segera)
    semua = conn.execute(
        "SELECT tgl_musnah FROM arsip WHERE status_musnah='aktif'"
    ).fetchall()
    mendekati = 0
    kritis_lt7 = 0
    for r in semua:
        status, sisa = status_retensi(r['tgl_musnah'])
        if status in ('kritis', 'segera'):
            mendekati += 1
        if status == 'kritis':
            kritis_lt7 += 1

    # Arsip baru hari ini
    hari_ini = date.today().strftime('%Y-%m-%d')
    baru_hari_ini = conn.execute(
        "SELECT COUNT(*) c FROM arsip WHERE dibuat_pada LIKE ?",
        (hari_ini + '%',)
    ).fetchone()['c']

    # Tren upload 6 bulan terakhir
    tren = []
    bulan_nama = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
                   'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
    today = date.today()
    for i in range(5, -1, -1):
        bulan_num = today.month - i
        tahun_target = today.year
        while bulan_num <= 0:
            bulan_num += 12
            tahun_target -= 1
        prefix_bulan = f'{tahun_target:04d}-{bulan_num:02d}'
        jumlah = conn.execute(
            "SELECT COUNT(*) c FROM arsip WHERE tanggal LIKE ?",
            (prefix_bulan + '%',)
        ).fetchone()['c']
        tren.append({'label': bulan_nama[bulan_num - 1], 'jumlah': jumlah})

    maks_tren = max([t['jumlah'] for t in tren] + [1])
    for t in tren:
        t['persen'] = round((t['jumlah'] / maks_tren) * 100) if maks_tren else 0

    # Notifikasi retensi (top 3 paling kritis/segera)
    rows_notif = conn.execute('''
        SELECT id, pembuat, kat, tgl_musnah FROM (
            SELECT id, pembuat, kategori as kat, tgl_musnah FROM arsip
            WHERE status_musnah='aktif' AND tgl_musnah IS NOT NULL
        ) ORDER BY tgl_musnah ASC LIMIT 3
    ''').fetchall()
    notifikasi = []
    for r in rows_notif:
        status, sisa = status_retensi(r['tgl_musnah'])
        if status in ('kritis', 'segera'):
            notifikasi.append({
                'id': r['id'], 'pembuat': r['pembuat'], 'kat': r['kat'],
                'status': status, 'sisa_hari': sisa,
            })

    # Log aktivitas terbaru
    rows_log = conn.execute('''
        SELECT aksi, detail, waktu FROM log_aktivitas
        ORDER BY id DESC LIMIT 6
    ''').fetchall()
    log_aktivitas = [dict(r) for r in rows_log]

    conn.close()

    return jsonify({
        'total_arsip': total_arsip,
        'arsip_bulan_ini': arsip_bulan_ini,
        'mendekati_retensi': mendekati,
        'kritis_lt7': kritis_lt7,
        'baru_hari_ini': baru_hari_ini,
        'tren_upload': tren,
        'distribusi_kategori': distribusi,
        'notifikasi_retensi': notifikasi,
        'log_aktivitas': log_aktivitas,
    })


# ================================================================
# 7. ROUTES — INPUT ARSIP
# ================================================================

@app.route('/api/nomor-arsip')
@login_required
def api_nomor_arsip():
    """Generate nomor arsip otomatis berdasarkan kategori."""
    kategori = request.args.get('kategori', '')
    prefix = PREFIX_KATEGORI.get(kategori, 'ARS')

    conn = get_db()
    row = conn.execute('SELECT urut FROM nomor_urut WHERE prefix=?', (prefix,)).fetchone()
    urut = row['urut'] if row else 1
    conn.close()

    tahun = datetime.now().year
    nomor = f'{prefix}-{tahun}-{str(urut).zfill(3)}'
    return jsonify({'nomor': nomor, 'prefix': prefix})


@app.route('/api/arsip', methods=['POST'])
@login_required
def api_simpan_arsip():
    """Simpan arsip baru: metadata ke SQLite, file ke folder lokal."""
    judul = request.form.get('judul', '').strip()
    kategori = request.form.get('kategori', '').strip()
    jenis = request.form.get('jenis', '').strip()
    tanggal = request.form.get('tanggal', '').strip()
    pembuat = request.form.get('pembuat', '').strip()
    retensi = request.form.get('retensi', '5 tahun').strip()
    keterangan = request.form.get('keterangan', '').strip()
    nomor = request.form.get('nomor', '').strip()

    # Validasi field wajib
    if not all([judul, kategori, jenis, tanggal, pembuat, nomor]):
        return jsonify({'error': 'Lengkapi semua field yang wajib diisi!'}), 400

    # Proses file upload (opsional)
    nama_file = None
    file_path_disimpan = None
    file_obj = request.files.get('file')
    if file_obj and file_obj.filename:
        if not allowed_file(file_obj.filename):
            return jsonify({'error': 'Format file tidak didukung (PDF, JPG, PNG, DOCX saja)'}), 400
        nama_file = secure_filename(file_obj.filename)
        ext = nama_file.rsplit('.', 1)[1].lower()
        # Nama file unik di server agar tidak bertabrakan
        file_path_disimpan = f'{nomor}.{ext}'
        file_obj.save(os.path.join(UPLOAD_FOLDER, file_path_disimpan))

    tgl_musnah = hitung_tgl_musnah(tanggal, retensi)

    conn = get_db()
    try:
        conn.execute('''
            INSERT INTO arsip (id, judul, kategori, jenis, tanggal, pembuat, retensi,
                                keterangan, nama_file, file_path, tgl_musnah,
                                status_musnah, dibuat_pada)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'aktif', ?)
        ''', (nomor, judul, kategori, jenis, tanggal, pembuat, retensi, keterangan,
              nama_file, file_path_disimpan, tgl_musnah,
              datetime.now().strftime('%Y-%m-%d %H:%M:%S')))

        # Naikkan nomor urut untuk prefix ini
        prefix = nomor.split('-')[0]
        conn.execute(
            'UPDATE nomor_urut SET urut = urut + 1 WHERE prefix=?', (prefix,)
        )
        conn.commit()
    except sqlite3.IntegrityError:
        conn.close()
        return jsonify({'error': f'Nomor arsip {nomor} sudah ada, coba lagi'}), 400

    conn.close()
    catat_log('upload', f'mengupload {nomor} — {judul}')

    return jsonify({'success': True, 'id': nomor, 'judul': judul, 'pembuat': pembuat})


# ================================================================
# 8. ROUTES — PENCARIAN
# ================================================================

@app.route('/api/arsip', methods=['GET'])
@login_required
def api_cari_arsip():
    """Cari/list arsip dengan filter: q (kata kunci), kategori, jenis, dari, sampai, pembuat."""
    q = request.args.get('q', '').strip().lower()
    kategori = request.args.get('kategori', '').strip()
    jenis = request.args.get('jenis', '').strip()
    dari = request.args.get('dari', '').strip()
    sampai = request.args.get('sampai', '').strip()
    pembuat = request.args.get('pembuat', '').strip().lower()

    sql = "SELECT * FROM arsip WHERE status_musnah='aktif'"
    params = []

    if kategori and kategori != 'Semua':
        sql += ' AND kategori LIKE ?'
        params.append(f'%{kategori}%')

    if jenis in ('masuk', 'keluar'):
        sql += ' AND jenis = ?'
        params.append(jenis)

    if dari:
        sql += ' AND tanggal >= ?'
        params.append(dari)

    if sampai:
        sql += ' AND tanggal <= ?'
        params.append(sampai)

    if pembuat:
        sql += ' AND LOWER(pembuat) LIKE ?'
        params.append(f'%{pembuat}%')

    sql += ' ORDER BY dibuat_pada DESC'

    conn = get_db()
    rows = conn.execute(sql, params).fetchall()
    conn.close()

    hasil = [arsip_row_to_dict(r) for r in rows]

    # Filter kata kunci dilakukan di Python (cek banyak kolom)
    if q:
        hasil = [
            a for a in hasil
            if q in a['id'].lower()
            or q in a['judul'].lower()
            or q in a['pembuat'].lower()
            or q in a['ket'].lower()
            or q in a['kat'].lower()
        ]

    if q:
        catat_log('cari', f'mencari "{q}" — {len(hasil)} hasil')

    return jsonify({'total': len(hasil), 'data': hasil[:20]})


@app.route('/api/arsip/<arsip_id>')
@login_required
def api_detail_arsip(arsip_id):
    conn = get_db()
    row = conn.execute('SELECT * FROM arsip WHERE id=?', (arsip_id,)).fetchone()
    conn.close()

    if not row:
        return jsonify({'error': 'Arsip tidak ditemukan'}), 404

    catat_log('lihat', f'membuka {arsip_id}')
    return jsonify(arsip_row_to_dict(row))


# ================================================================
# 9. ROUTES — FILE UPLOAD (akses file tersimpan)
# ================================================================

@app.route('/uploads/<path:filename>')
@login_required
def uploaded_file(filename):
    """Sajikan file arsip yang sudah diupload (untuk preview/download)."""
    return send_from_directory(UPLOAD_FOLDER, filename)


# ================================================================
# 10. ROUTES — RETENSI
# ================================================================

@app.route('/api/retensi')
@login_required
def api_retensi():
    """Ambil daftar arsip aktif beserta status retensinya. Filter: status (kritis/segera/aman/semua)."""
    status_filter = request.args.get('status', 'semua')

    conn = get_db()
    rows = conn.execute(
        "SELECT * FROM arsip WHERE status_musnah='aktif' ORDER BY tgl_musnah ASC"
    ).fetchall()
    conn.close()

    hasil = []
    for r in rows:
        status, sisa = status_retensi(r['tgl_musnah'])
        if status_filter != 'semua' and status != status_filter:
            continue
        hasil.append({
            'id': r['id'],
            'nama': r['judul'] or f"{r['kategori']} — {r['pembuat']}",
            'kat': r['kategori'],
            'dibuat': format_tanggal_indo(r['tanggal']),
            'musnah': format_tanggal_indo(r['tgl_musnah']) if r['tgl_musnah'] else 'Permanen',
            'sisa': sisa,
            'status': status,
        })

    return jsonify({'data': hasil})


@app.route('/api/arsip/<arsip_id>/musnahkan', methods=['POST'])
@login_required
def api_musnahkan(arsip_id):
    conn = get_db()
    row = conn.execute('SELECT * FROM arsip WHERE id=?', (arsip_id,)).fetchone()
    if not row:
        conn.close()
        return jsonify({'error': 'Arsip tidak ditemukan'}), 404

    conn.execute("UPDATE arsip SET status_musnah='musnah' WHERE id=?", (arsip_id,))
    conn.commit()

    # Hapus file fisik kalau ada
    if row['file_path']:
        path_file = os.path.join(UPLOAD_FOLDER, row['file_path'])
        if os.path.exists(path_file):
            os.remove(path_file)

    conn.close()
    catat_log('musnah', f'memusnahkan {arsip_id}')

    return jsonify({'success': True, 'id': arsip_id})


# ================================================================
# 11. ROUTES — BACKUP
# ================================================================

@app.route('/api/backup/riwayat')
@login_required
def api_backup_riwayat():

    conn = get_db()

    rows = conn.execute("""
        SELECT *
        FROM backup_log
        ORDER BY id DESC
        LIMIT 20
    """).fetchall()

    conn.close()

    return jsonify({
        'data': [dict(r) for r in rows]
    })

@app.route('/api/backup/manual', methods=['POST'])
@login_required
def api_backup_manual():

    os.makedirs('backups', exist_ok=True)

    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')

    nama_zip = f'backup_{timestamp}.zip'
    path_zip = os.path.join('backups', nama_zip)

    try:

        with zipfile.ZipFile(path_zip, 'w', zipfile.ZIP_DEFLATED) as zipf:

            # Backup database
            if os.path.exists(DB_PATH):
                zipf.write(DB_PATH, arcname='archill.db')

            # Backup folder uploads
            if os.path.exists(UPLOAD_FOLDER):

                for root, dirs, files in os.walk(UPLOAD_FOLDER):

                    for file in files:

                        file_path = os.path.join(root, file)

                        arcname = os.path.relpath(
                            file_path,
                            start=os.path.dirname(UPLOAD_FOLDER)
                        )

                        zipf.write(file_path, arcname=arcname)

        ukuran_bytes = os.path.getsize(path_zip)

        ukuran_mb = ukuran_bytes / (1024 * 1024)

        ukuran_str = (
            f'{ukuran_mb:.1f} MB'
            if ukuran_mb >= 1
            else f'{ukuran_bytes / 1024:.1f} KB'
        )

        waktu = datetime.now().strftime('%Y-%m-%d %H:%M:%S')

        conn = get_db()

        conn.execute('''
            INSERT INTO backup_log
            (tipe, ukuran, tujuan, status, waktu)
            VALUES (?, ?, ?, ?, ?)
        ''', (
            'Manual',
            ukuran_str,
            path_zip,
            'Berhasil',
            waktu
        ))

        conn.commit()
        conn.close()

        return jsonify({
            'success': True,
            'ukuran': ukuran_str,
            'waktu': waktu,
            'file': nama_zip
        })

    except Exception as e:

        conn = get_db()

        conn.execute('''
            INSERT INTO backup_log
            (tipe, ukuran, tujuan, status, waktu)
            VALUES (?, ?, ?, ?, ?)
        ''', (
            'Manual',
            '-',
            'Local Server',
            'Gagal',
            datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        ))

        conn.commit()
        conn.close()

        return jsonify({
            'success': False,
            'message': str(e)
        }), 500

# ================================================================
# 12. ROUTES — RESTORE
# ================================================================

BACKUP_DIR = os.path.join(BASE_DIR, 'backups')

@app.route('/api/backup/daftar-file')
@login_required
def api_backup_daftar_file():
    """Ambil daftar file ZIP yang tersedia di folder backups."""
    os.makedirs(BACKUP_DIR, exist_ok=True)

    hasil = []
    for nama in sorted(os.listdir(BACKUP_DIR), reverse=True):
        if not nama.endswith('.zip'):
            continue
        path = os.path.join(BACKUP_DIR, nama)
        ukuran_bytes = os.path.getsize(path)
        ukuran_mb = ukuran_bytes / (1024 * 1024)
        ukuran_str = (
            f'{ukuran_mb:.1f} MB' if ukuran_mb >= 1
            else f'{ukuran_bytes / 1024:.1f} KB'
        )

        # Baca isi ZIP untuk info jumlah file
        try:
            with zipfile.ZipFile(path, 'r') as z:
                isi = z.namelist()
                ada_db = 'archill.db' in isi
                jumlah_file_upload = len([f for f in isi if f.startswith('uploads/')])
        except Exception:
            ada_db = False
            jumlah_file_upload = 0

        # Parse timestamp dari nama file: backup_YYYYMMDD_HHMMSS.zip
        try:
            bagian = nama.replace('backup_', '').replace('.zip', '')
            tgl_str, jam_str = bagian.split('_')
            waktu_obj = datetime.strptime(f'{tgl_str} {jam_str}', '%Y%m%d %H%M%S')
            waktu_tampil = waktu_obj.strftime('%Y-%m-%d %H:%M:%S')
        except Exception:
            waktu_tampil = '—'

        hasil.append({
            'nama': nama,
            'ukuran': ukuran_str,
            'waktu': waktu_tampil,
            'ada_db': ada_db,
            'jumlah_file_upload': jumlah_file_upload,
        })

    return jsonify({'data': hasil})


@app.route('/api/backup/restore', methods=['POST'])
@login_required
def api_backup_restore():
    """
    Restore data dari file ZIP backup yang dipilih.
    Proses:
      1. Validasi ZIP ada di folder backups
      2. Ekstrak archill.db → ganti DB aktif
      3. Ekstrak folder uploads/ → ganti isi folder uploads
      4. Catat ke log_aktivitas (menggunakan DB yang baru saja direstore)
    """
    data = request.get_json(silent=True) or {}
    nama_file = (data.get('nama_file') or '').strip()

    if not nama_file or not nama_file.endswith('.zip'):
        return jsonify({'error': 'Nama file backup tidak valid'}), 400

    # Pastikan nama file tidak mengandung path traversal
    nama_file = os.path.basename(nama_file)
    path_zip = os.path.join(BACKUP_DIR, nama_file)

    if not os.path.exists(path_zip):
        return jsonify({'error': f'File backup "{nama_file}" tidak ditemukan'}), 404

    try:
        with zipfile.ZipFile(path_zip, 'r') as z:
            isi = z.namelist()

            # --- 1. Restore database ---
            if 'archill.db' in isi:
                # Buat backup DB saat ini sebelum ditimpa
                db_backup_sementara = DB_PATH + '.sebelum_restore'
                if os.path.exists(DB_PATH):
                    shutil.copy2(DB_PATH, db_backup_sementara)
                z.extract('archill.db', path=BASE_DIR)
            else:
                return jsonify({'error': 'File backup tidak mengandung database (archill.db)'}), 400

            # --- 2. Restore file uploads ---
            file_upload_di_zip = [f for f in isi if f.startswith('uploads/') and not f.endswith('/')]
            if file_upload_di_zip:
                # Kosongkan folder uploads saat ini dulu
                if os.path.exists(UPLOAD_FOLDER):
                    shutil.rmtree(UPLOAD_FOLDER)
                os.makedirs(UPLOAD_FOLDER, exist_ok=True)

                for nama_entry in file_upload_di_zip:
                    # Ekstrak ke static/ sehingga uploads/xxx.pdf → static/uploads/xxx.pdf
                    z.extract(nama_entry, path=os.path.join(BASE_DIR, 'static'))

        # --- 3. Catat log di DB yang baru saja direstore ---
        catat_log('restore', f'restore dari {nama_file}')

        # Hapus backup sementara kalau ada
        db_backup_tmp = DB_PATH + '.sebelum_restore'
        if os.path.exists(db_backup_tmp):
            os.remove(db_backup_tmp)

        return jsonify({
            'success': True,
            'pesan': f'Data berhasil dipulihkan dari {nama_file}',
            'jumlah_file': len(file_upload_di_zip),
        })

    except zipfile.BadZipFile:
        return jsonify({'error': 'File ZIP rusak atau tidak valid'}), 400
    except Exception as e:
        # Coba pulihkan DB lama kalau restore gagal di tengah jalan
        db_backup_tmp = DB_PATH + '.sebelum_restore'
        if os.path.exists(db_backup_tmp):
            shutil.copy2(db_backup_tmp, DB_PATH)
            os.remove(db_backup_tmp)
        return jsonify({'error': f'Restore gagal: {str(e)}'}), 500


# ================================================================
# 13. JALANKAN APLIKASI
# ================================================================

print(app.url_map)

if __name__ == '__main__':
    init_db()
    app.run(debug=True)