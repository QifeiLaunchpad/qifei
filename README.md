# 起飞 Qifei

Launchpad token di X Layer. Satu transaksi membuat token, membuka pool Uniswap v4 terhadap OKB, dan mengunci seluruh likuiditas.

| Folder | Isi |
| --- | --- |
| `contracts/` | Smart contract (Foundry): `Launchpad`, `QifeiHook`, `QifeiToken`, `Flywheel` |
| `indexer/` | Membaca transaksi untuk grafik, daftar trade, holder, volume 24 jam |
| `web/` | Situs (React + Vite) |

## Mengganti brand

- Nama, ticker, link sosial: `web/src/config.ts`
- Logo: `web/logo.py` membuat semua versinya (`logo.svg`, `logo-square.svg`, `mark-white.svg`, `mark-black.svg` di `web/public/`). Untuk X/Telegram pakai `logo-1024.png`. Huruf 起飞 ada di `web/src/Hanzi.tsx`
- Warna: dua baris pertama `web/src/styles.css`
- Teks Inggris dan Mandarin: berpasangan dalam `tr('English', '中文')` di `web/src`
- Judul tab: `web/index.html`

## Deploy ke X Layer

**Sebelum memakai uang sungguhan, minta audit independen untuk `contracts/src`.** Kontrak ini sudah diuji di chain lokal dan di salinan lokal X Layer dengan Uniswap v4 asli, tetapi belum diaudit.

Butuh [Foundry](https://getfoundry.sh), Node 22.13+, dan wallet berisi OKB untuk gas.

1. Siapkan kontrak dan jalankan tes:

   ```bash
   cd contracts && npm install && forge test
   ```

   Untuk mengulang semua tes terhadap Uniswap v4 asli di salinan X Layer:

   ```bash
   XLAYER_FORK=https://rpc.xlayer.tech FOUNDRY_FUZZ_RUNS=64 forge test --match-contract XLayerForkTest
   ```

2. Simpan kunci wallet deployer (terenkripsi, tidak masuk ke file proyek):

   ```bash
   cast wallet import deployer --interactive
   ```

3. Simulasikan dulu. Ganti kedua alamat; `TREASURY` menerima 20% dari fee dasar:

   ```bash
   TREASURY=0xTREASURY forge script script/Deploy.s.sol --rpc-url xlayer --account deployer --sender 0xDEPLOYER
   ```

4. Kalau simulasi berhasil, ulangi perintah itu dengan tambahan `--broadcast`. Alamat kontrak tersimpan di `contracts/deployments/196.json`.

5. Jalankan indexer di server yang selalu menyala (bukan hosting statis):

   ```bash
   cd indexer && npm install && npm start
   ```

   Pengaturan lewat environment: `RPC_URL`, `CHUNK` (batas blok per permintaan log), `PORT`, `DB`, `CORS_ORIGIN`. Taruh di belakang HTTPS.

6. Salin `web/.env.example` ke `web/.env.local`, isi alamat dari langkah 4 dan URL indexer, lalu:

   ```bash
   cd web && npm install && npm run build
   ```

   Unggah `web/dist` ke hosting statis mana pun.

7. Buat token utama lewat situs, lalu daftarkan ke flywheel. **Hanya bisa sekali**:

   ```bash
   cast send 0xFLYWHEEL "setMainToken(address)" 0xTOKEN --rpc-url https://rpc.xlayer.tech --account deployer
   ```

8. Flywheel dijalankan dari halaman Flywheel dengan wallet keeper (awalnya wallet deployer).

Setelah deploy, pindahkan kepemilikan `Launchpad` dan `Flywheel` ke multisig dengan `transferOwnership`.

## Aturan ekonomi

- Fee dasar 1%: 50% buyback dan burn, 30% holder token utama, 20% treasury.
- Pajak kreator 0–5%, dibagi antara holder dan kreator, permanen sejak launch.
- Market cap awal sekitar 25 OKB. Ubah untuk launch berikutnya dengan `setStartTick`.

## Batasan yang diketahui

- Trader mahir dengan router sendiri bisa meminjam token pool sesaat dan mengambil kembali sebagian pajak holder dari trade miliknya. Fee dasar, bagian kreator, dan OKB milik orang lain tidak terpengaruh.
- Token yang disimpan di kontrak lain mengumpulkan reward untuk kontrak itu, bukan pemiliknya.
- Indexer menunggu 3 blok tetapi tidak menangani reorg yang lebih dalam.
- Situs menampilkan 400 token terbaru.
