# SenjaRace — Firebase Authentication & Firestore Setup

Project ini memakai:
- Firebase Authentication: login dengan email + password.
- Cloud Firestore: menyimpan dokumen race pada koleksi `races`.
- Cloud Firestore: sumber data racer untuk dropdown pada koleksi `racers`.

## A. Buat project Firebase

1. Buka https://console.firebase.google.com/
2. Buat project Firebase (atau gunakan project yang sudah kamu buat).
3. Tambahkan aplikasi Web dari Project settings > General > Your apps.
   Walaupun aplikasi dijalankan melalui Cordova, konfigurasi Firebase Web SDK tetap digunakan.
4. Salin konfigurasi SDK (apiKey, authDomain, projectId, messagingSenderId, appId).

## B. Isi konfigurasi aplikasi

Buka `www/js/firebase-config.js` dan ganti semua nilai `ISI_...` dengan konfigurasi dari Firebase Console.

Contoh bentuknya (gunakan nilai project milikmu, jangan menyalin contoh ini):
```js
const FIREBASE_CONFIG = {
  apiKey: "AIza...",
  authDomain: "nama-project.firebaseapp.com",
  projectId: "nama-project",
  storageBucket: "nama-project.firebasestorage.app",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef"
};
```

Jangan memasukkan service-account JSON atau private key ke aplikasi Cordova. Firebase Web config memang digunakan di sisi aplikasi; keamanan data tetap harus diatur melalui Authentication dan Firestore Rules.

## C. Aktifkan login email/password

1. Firebase Console > Authentication.
2. Klik Get started jika diminta.
3. Buka Sign-in method (atau Sign-in providers).
4. Aktifkan Email/Password.
5. Buka tab Users > Add user.
6. Buat email dan password operator/admin.
7. Gunakan akun tersebut pada halaman login SenjaRace.

Aplikasi ini hanya menyediakan login. Tidak ada pendaftaran akun publik dari aplikasi.

## D. Buat Cloud Firestore dan struktur data racer

1. Firebase Console > Firestore Database.
2. Klik Create database.
3. Pilih mode production (rules akan diatur pada langkah F).
4. Pilih lokasi database yang paling dekat dan sesuai kebutuhan project.
5. Setelah database dibuat, buka tab Data.
6. Klik Start collection.
7. Isi Collection ID: `racers`.
8. Buat dokumen pertama (Document ID boleh Auto-ID).
9. Tambahkan field berikut:

| Field | Type | Contoh |
|---|---|---|
| `name` | string | Hendes |
| `createdAt` | timestamp | (opsional) |

Contoh struktur:
```text
racers (collection)
  ├── auto-id-1 (document)
  │     ├── name: "Hendes"
  │     └── createdAt: timestamp
  ├── auto-id-2 (document)
  │     └── name: "Budi"
  └── auto-id-3 (document)
        └── name: "Andi"
```

**Penting:** nama koleksi harus persis `racers`, dan nama field yang direkomendasikan adalah `name` (huruf kecil). Kode juga menerima `nama` atau `displayName`, tetapi gunakan `name` agar konsisten.

Setiap racer yang mendaftar nantinya ditambahkan sebagai satu dokumen baru ke koleksi `racers`. Setelah dokumen tersimpan, dropdown di halaman detail race akan memperbarui daftar secara otomatis. Jika koleksi masih kosong, aplikasi menampilkan `Belum ada racer terdaftar`.

Data racer master tidak otomatis dibuat dari fitur "Atau tambah peserta manual". Fitur itu hanya menambahkan peserta ke race yang sedang dibuka, bukan ke koleksi `racers`.

## E. Struktur data race

Aplikasi menggunakan koleksi `races` yang dibuat otomatis saat kamu membuat race pertama dari tombol `+`.

Dokumen race menyimpan antara lain:
- `name`: nama race
- `date`: tanggal race
- `racers`: array peserta yang dimasukkan ke race tersebut
- `babak`: data jalur/babak
- `createdAt`: waktu pembuatan

Saat racer master dipilih dari dropdown, aplikasi menyalin `name` dan ID dokumen master ke array `racers` pada dokumen race. Dengan demikian, daftar peserta race tetap tersimpan pada race masing-masing.

## F. Firestore Security Rules

Buka Firestore Database > Rules. Gunakan aturan berikut sebagai baseline jika hanya akun yang login yang boleh mengelola race, sedangkan data master racer dibaca oleh akun login dan dikelola melalui Firebase Console:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() {
      return request.auth != null;
    }

    match /races/{raceId} {
      allow read, write: if signedIn();
    }

    match /racers/{racerId} {
      allow read: if signedIn();
      allow write: if false;
    }
  }
}
```

Dengan aturan ini:
- Akun yang berhasil login dapat membaca dan mengubah data `races`.
- Akun yang berhasil login dapat membaca `racers` untuk dropdown.
- Aplikasi tidak dapat menambah/mengubah/menghapus data master `racers`.
- Admin menambah/memperbarui data racer melalui Firebase Console.

Jika kelak kamu membuat halaman pendaftaran racer di aplikasi, rules untuk `racers` perlu dirancang ulang agar hanya operasi yang memang diperlukan yang diizinkan. Jangan membuka `allow read, write: if true`.

## G. Menjalankan project Cordova

Dari terminal, masuk ke folder project lalu jalankan:
```bash
cordova platform ls
cordova run android
```

Jika platform Android belum ada:
```bash
cordova platform add android
cordova run android
```

Perangkat/emulator membutuhkan koneksi internet untuk mengakses Firebase SDK dan layanan Firebase.

## File penting yang sudah disiapkan

- `www/index.html`: halaman login, dashboard, dropdown racer.
- `www/css/style.css`: gaya halaman login dan aplikasi.
- `www/js/app.js`: Firebase Authentication, listener Firestore, race dan racer.
- `www/js/firebase-config.js`: konfigurasi Firebase milik project.
- `firestore.rules`: contoh rules sesuai skema di atas.

## Checklist sebelum dicoba

- [ ] Firebase config sudah diisi.
- [ ] Authentication Email/Password sudah aktif.
- [ ] Akun login sudah dibuat di Authentication > Users.
- [ ] Cloud Firestore sudah dibuat.
- [ ] Rules sudah dipublikasikan.
- [ ] Koleksi `racers` sudah dibuat dan minimal satu dokumen `name` ditambahkan (jika ingin menguji dropdown).
- [ ] Aplikasi dijalankan dengan koneksi internet.
