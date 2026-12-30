
// ==================================================
// 1. IMPORT FIREBASE
// ==================================================

import { auth, db } from "./firebase.js";

import {
    signInWithEmailAndPassword,
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    collection,
    getDocs,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    serverTimestamp,
    runTransaction,
    query,
    where,
    Timestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";


// ==================================================
// 2. KONFIGURASI DAN VARIABEL GLOBAL
// ==================================================

const app = document.getElementById("app");

const INVENTORY_COLLECTION = "INVENTARIS";
const TRANSACTIONS_COLLECTION = "TRANSAKSI";

const GOOGLE_CLIENT_ID =
    "811834629049-jdsvujrb0b3223q5a1q4s6u7dplvg9f1.apps.googleusercontent.com";

const DRIVE_SCOPE =
    "https://www.googleapis.com/auth/drive.file";

// STATUS APLIKASI
let currentUser = null;
let currentRole = null;
let currentPage = "dashboard";

// DATA
let inventory = [];
let transactions = [];

let searchQuery = "";

// GOOGLE DRIVE
let tokenClient = null;
let driveToken = null;

// FOTO INVENTARIS
let selectedPhoto = null;
let previewURL = null;

// EDIT INVENTARIS
let editingInventoryId = null;

// PILIH UNIT TRANSAKSI
let selectedInventoryItem = null;

// STATUS PROSES
let isSaving = false;
let isDeleting = false;
let isSavingTransaction = false;

  
// ==================================================
// 3. UTILITAS
// ==================================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

// FORMAT RUPIAH
function formatRupiah(value) {
    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        maximumFractionDigits: 0
    }).format(Number(value || 0));
}

// GENERATE NOMOR INVOICE
function generateInvoiceNumber() {
    const now = new Date();

    const tanggal = now
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, "");

    const waktu = now
        .toTimeString()
        .slice(0, 8)
        .replace(/:/g, "");

    const random = Math.floor(100 + Math.random() * 900);

    return `INV-${tanggal}-${waktu}-${random}`;
}

// FORMAT TANGGAL
function formatTanggal(value) {
    if (!value) return "-";

    return new Date(value).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric"
    });
}

// ==================================================
// 4. GOOGLE DRIVE
// ==================================================

function initializeGoogleDrive() {
    if (!window.google?.accounts?.oauth2) {
        return false;
    }

    if (tokenClient) {
        return true;
    }

    tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: DRIVE_SCOPE,

        callback: response => {
            if (response.error) {
                showDriveMessage(
                    "Gagal mendapatkan izin Google Drive: " +
                    response.error
                );
                return;
            }

            driveToken = response.access_token;

            showDriveMessage(
                "Google Drive berhasil terhubung."
            );
        },

        error_callback: error => {
            showDriveMessage(
                "Google OAuth gagal: " +
                (error.message || error.type || "Tidak diketahui")
            );
        }
    });

    return true;
}

function connectGoogleDrive() {
    if (!window.google?.accounts?.oauth2) {
        showDriveMessage(
            "Google Identity Services belum dimuat. Periksa koneksi dan muat ulang halaman."
        );
        return;
    }

    if (!initializeGoogleDrive()) {
        showDriveMessage("Gagal menyiapkan Google Drive.");
        return;
    }

    try {
        tokenClient.requestAccessToken({
            prompt: driveToken ? "" : "consent"
        });
    } catch (error) {
        showDriveMessage("Gagal membuka Google: " + error.message);
    }
}

function showDriveMessage(message) {
    const element = document.getElementById("drive-status");

    if (element) {
        element.textContent = message;
    }
}

// ==================================================
// 5. UPLOAD FOTO GOOGLE DRIVE
// ==================================================

async function uploadDrivePhoto(file) {
    if (!driveToken) {
        throw new Error("Google Drive belum terhubung.");
    }

    if (!file || !file.type.startsWith("image/")) {
        throw new Error("File harus berupa gambar.");
    }

    const metadata = {
        name: "DikyPhoneStore_" + Date.now() + "_" + file.name,
        mimeType: file.type
    };

    const boundary = "-------DikyPhoneStoreBoundary";

    const body =
        `--${boundary}\r\n` +
        "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
        JSON.stringify(metadata) +
        `\r\n--${boundary}\r\n` +
        `Content-Type: ${file.type}\r\n\r\n`;

    const end = `\r\n--${boundary}--`;

    const multipart = new Blob([
        body,
        file,
        end
    ], {
        type: "multipart/related; boundary=" + boundary
    });

    const response = await fetch(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name",
        {
            method: "POST",
            headers: {
                Authorization: "Bearer " + driveToken
            },
            body: multipart
        }
    );

    const result = await response.json();

    if (!response.ok) {
        throw new Error(
            result.error?.message ||
            "Upload foto ke Google Drive gagal."
        );
    }

    return result;
}

// ==================================================
// 6. LOGIN FIREBASE
// ==================================================

function showLogin() {
    app.innerHTML = `
        <div class="login-wrapper">
            <div class="login-card">
                <h2>DIKY <span style="color:#3b82f6">PHONE STORE</span></h2>
                <p>Silakan login untuk masuk ke sistem.</p>

                <form id="login-form">
                    <label>Email</label>
                    <input
                        class="form-input"
                        id="login-email"
                        type="email"
                        placeholder="Masukkan email"
                        required
                    >

                    <label>Password</label>
                    <input
                        class="form-input"
                        id="login-password"
                        type="password"
                        placeholder="Masukkan password"
                        required
                    >

                    <button class="primary-btn" style="width:100%" type="submit">
                        Login
                    </button>

                    <div id="login-message" class="message"></div>
                </form>
            </div>
        </div>
    `;

    document.getElementById("login-form")
        .addEventListener("submit", async event => {
            event.preventDefault();

            const email = document.getElementById("login-email").value.trim();
            const password = document.getElementById("login-password").value;
            const message = document.getElementById("login-message");
            const button = event.target.querySelector("button");

            button.disabled = true;
            message.textContent = "Sedang login...";

            try {
                await signInWithEmailAndPassword(auth, email, password);

            } catch (error) {
                message.textContent = "Login gagal: " + error.message;
                button.disabled = false;
            }
        });
}


// ==================================================
// 7. DASHBOARD UTAMA
// ==================================================

function showDashboard() {
    const isAdmin = currentRole === "admin";

    app.innerHTML = `
        <div class="app-layout">

            <aside class="sidebar">
                <div class="brand">
                    DIKY <span>PHONE STORE</span>
                </div>

                <div class="menu-label">MENU UTAMA</div>

                <div class="menu-list">

                    <button class="menu-item active" data-page="dashboard">
                        ▦ Dashboard
                    </button>

                    <button class="menu-item" data-page="inventaris">
                        ▣ Inventaris
                    </button>

                    <button class="menu-item" data-page="transaksi">
                        ⇄ Transaksi
                    </button>

                    ${isAdmin ? `
                        <button class="menu-item" data-page="pelanggan">
                            ♙ Pelanggan
                        </button>

                        <button class="menu-item" data-page="laporan">
                            ▤ Laporan
                        </button>
                    ` : ""}

                </div>

                <div class="sidebar-bottom">
                    <div style="font-size:12px;color:#94a3b8;margin-bottom:5px">
                        ${escapeHTML(currentUser.email || "")}
                    </div>

                    <div style="font-size:12px;color:#38bdf8;margin-bottom:10px">
                        ${isAdmin ? "ADMIN" : "KARYAWAN"}
                    </div>

                    <button class="menu-item" id="logout-button">
                        ↪ Logout
                    </button>
                </div>
            </aside>

            <main class="main-area">
                <header class="topbar">
                    <div class="topbar-title">Diky Phone Store</div>

                    <input
                        class="search-box"
                        id="global-search"
                        placeholder="Cari IMEI, merek, model..."
                    >
                </header>

                <section class="content" id="page-content">
                    <div class="empty-state">Memuat dashboard...</div>
                </section>
            </main>

        </div>
    `;

    document.querySelectorAll("[data-page]").forEach(button => {
        button.addEventListener("click", () => {
            const page = button.dataset.page;

            // KARYAWAN TIDAK BOLEH MEMBUKA MENU ADMIN
            if (
                !isAdmin &&
                ["pelanggan", "laporan"].includes(page)
            ) {
                return;
            }

            currentPage = page;

            document.querySelectorAll("[data-page]").forEach(item => {
                item.classList.toggle("active", item === button);
            });

            renderPage();
        });
    });

    document.getElementById("logout-button")
        .addEventListener("click", async () => {
            driveToken = null;
            await signOut(auth);
        });

    document.getElementById("global-search")
        .addEventListener("input", event => {
            searchQuery = event.target.value.toLowerCase();

            if (currentPage === "inventaris") {
                renderInventory();
            } else if (currentPage === "transaksi") {
                renderTransactions();
            }
        });

    initializeGoogleDrive();
    loadInventory();
}


// ==================================================
// 8. LOAD DATA INVENTARIS
// ==================================================

async function loadInventory() {
    const content = document.getElementById("page-content");

    try {
        let snapshot;

        const inventoryCollection = collection(
            db,
            INVENTORY_COLLECTION
        );

        // ADMIN: MEMUAT SEMUA INVENTARIS
        if (currentRole === "admin") {

            snapshot = await getDocs(inventoryCollection);

        }

        // KARYAWAN: HANYA MEMUAT UNIT TERSEDIA
        else if (currentRole === "karyawan") {

            const employeeInventoryQuery = query(
                inventoryCollection,
                where("status", "==", "tersedia")
            );

            snapshot = await getDocs(employeeInventoryQuery);

        } else {
            inventory = [];
            transactions = [];
            return;
        }

        inventory = snapshot.docs.map(document => ({
            firestore_id: document.id,
            ...document.data()
        }));
        
    await loadTransactions(); 

        renderPage();

    } catch (error) {
        console.error("Gagal memuat inventaris:", error);

        if (!content) return;

        content.innerHTML = `
            <div class="panel">
                <h3>Gagal memuat inventaris</h3>
                <p class="message">${escapeHTML(error.message)}</p>

                <button class="secondary-btn" id="retry-load">
                    Coba Lagi
                </button>
            </div>
        `;

        document.getElementById("retry-load")
            .addEventListener("click", loadInventory);
    }
}


// ==================================================
// 9. NAVIGASI HALAMAN
// ==================================================

function renderPage() {

    // BLOKIR HALAMAN KHUSUS ADMIN
    if (
        currentRole !== "admin" &&
        ["pelanggan", "laporan"].includes(currentPage)
    ) {
        currentPage = "dashboard";
    }

    if (currentPage === "dashboard") {
        renderDashboard();

    } else if (currentPage === "inventaris") {
        renderInventory();

    } else if (currentPage === "transaksi") {
        renderTransactions();

    } else {
        renderComingSoon(currentPage);
    }
}

// ==================================================
// 9. MENU TRANSAKSI PENJUALAN
// ==================================================

function renderTransactions() {
    const content = document.getElementById("page-content");
    if (!content) return;

    // HANYA UNIT TERSEDIA
    const tersedia = inventory.filter(item =>
        String(item.status || "").trim().toLowerCase() === "tersedia"
    );

    content.innerHTML = `
        <div class="page-heading">
            <h2>Transaksi Penjualan</h2>
            <p>Kelola penjualan dan invoice Diky Phone Store.</p>
        </div>

        <div class="stats-grid">
            <div class="stat-card">
                <p>Unit Siap Dijual</p>
                <h2>${tersedia.length}</h2>
            </div>

            <div class="stat-card">
                <p>Total Transaksi</p>
                <h2>${transactions.length}</h2>
            </div>
        </div>

        <div class="panel">
            <h3>Riwayat Transaksi</h3>
            <p>Lihat semua penjualan yang sudah tersimpan.</p>

            <button
                class="primary-btn"
                type="button"
                id="open-transaction-history"
                style="margin-top:12px"
            >
                Buka Riwayat Transaksi
            </button>
        </div>

        <div class="panel">
            <h3>Cari Unit Handphone</h3>

            <input
                type="text"
                id="search-imei"
                class="form-input"
                placeholder="Masukkan IMEI 1, IMEI 2, atau ID Unit..."
                style="width:100%;margin:15px 0"
            >

            <div id="imei-results">
                <p style="color:#94a3b8">
                    Masukkan IMEI untuk mencari unit.
                </p>
            </div>
        </div>
    `;

    document.getElementById("open-transaction-history")
        .addEventListener("click", async () => {
            await loadTransactions();
            renderTransactionHistory();
        });

    const searchInput = document.getElementById("search-imei");
    const results = document.getElementById("imei-results");

    searchInput.addEventListener("input", () => {
        const keyword = searchInput.value.trim().toLowerCase();

        if (!keyword) {
            results.innerHTML = `
                <p style="color:#94a3b8">
                    Masukkan IMEI untuk mencari unit.
                </p>
            `;
            return;
        }

        // FILTER ULANG DARI DATA INVENTARIS TERBARU
        const hasil = inventory.filter(item => {
            const status =
                String(item.status || "").trim().toLowerCase();

            if (status !== "tersedia") return false;

            return [
                item.id_unit,
                item.merek,
                item.model,
                item.imei_1,
                item.imei_2,
                item.serial_number
            ].some(value =>
                String(value || "").toLowerCase().includes(keyword)
            );
        });

        if (!hasil.length) {
            results.innerHTML = `
                <p style="color:#f87171">
                    Unit tersedia tidak ditemukan.
                </p>
            `;
            return;
        }

        results.innerHTML = hasil.map((item, index) => `
            <div class="panel" style="margin-top:12px">
                <h3>
                    ${escapeHTML(item.merek || "")}
                    ${escapeHTML(item.model || "")}
                </h3>

                <p>IMEI 1: ${escapeHTML(item.imei_1 || "-")}</p>
                <p>IMEI 2: ${escapeHTML(item.imei_2 || "-")}</p>
                <p>ID Unit: ${currentRole === "admin" ? `
                <p>Harga Modal: ${formatRupiah(item.harga_modal)}</p>
                ` : ""}
                <p>Harga Jual: ${formatRupiah(item.harga_jual_target)}</p>
                <p>Status: Tersedia</p>

                <button
                    class="primary-btn"
                    type="button"
                    data-select-unit="${index}"
                    style="margin-top:12px"
                >
                    Pilih Unit
                </button>
            </div>
        `).join("");

        results.querySelectorAll("[data-select-unit]").forEach(button => {
            button.addEventListener("click", () => {
                const index = Number(button.dataset.selectUnit);
                const selected = hasil[index];

                if (
                    !selected ||
                    String(selected.status || "").trim().toLowerCase() !== "tersedia"
                ) {
                    alert("Unit sudah tidak tersedia.");
                    return;
                }

                selectedInventoryItem = selected;
                showTransactionForm();
            });
        });
    });
}



// ==================================================
// 10. DASHBOARD KEUANGAN DAN GRAFIK
// ==================================================

function renderDashboard() {
    const content = document.getElementById("page-content");
    if (!content) return;

    // TANGGAL HARI INI
    const sekarang = new Date();

    const hariIni =
        sekarang.getFullYear() + "-" +
        String(sekarang.getMonth() + 1).padStart(2, "0") + "-" +
        String(sekarang.getDate()).padStart(2, "0");

    // STOK AKTIF
    const stokAktif = inventory.filter(item =>
        String(item.status || "").trim().toLowerCase() !== "terjual"
    );

    const tersedia = stokAktif.filter(item =>
        String(item.status || "").trim().toLowerCase() === "tersedia"
    );

    // ==============================================
    // DASHBOARD KARYAWAN
    // ==============================================

    if (currentRole === "karyawan") {

        const transaksiHariIni = transactions.filter(item =>
            String(item.transaction_date || "").slice(0, 10) === hariIni
        );

        const omzetHariIni = transaksiHariIni.reduce(
            (sum, item) => sum + Number(item.total_bayar || 0), 0
        );

        const jumlahTerjualHariIni = transaksiHariIni.length;

        content.innerHTML = `
            <div class="page-heading">
                <h2>Dashboard Karyawan</h2>
                <p>Ringkasan aktivitas penjualan hari ini.</p>
            </div>

            <div class="stats-grid">
                <div class="stat-card">
                    <p>Stok Tersedia</p>
                    <h2>${tersedia.length}</h2>
                </div>

                <div class="stat-card">
                    <p>Penjualan Hari Ini</p>
                    <h2>${jumlahTerjualHariIni}</h2>
                </div>

                <div class="stat-card">
                    <p>Omzet Hari Ini</p>
                    <h2 style="font-size:18px">
                        ${formatRupiah(omzetHariIni)}
                    </h2>
                </div>
            </div>

            <div class="panel">
                <h3>Aktivitas Hari Ini</h3>

                <p>
                    Total unit terjual hari ini:
                    <strong>${jumlahTerjualHariIni} unit</strong>
                </p>

                <p>
                    Total omzet hari ini:
                    <strong>${formatRupiah(omzetHariIni)}</strong>
                </p>
            </div>

            <div class="panel">
                <h3>Informasi Akun</h3>

                <p>Role: Karyawan</p>

                <p>
                    Email:
                    ${escapeHTML(currentUser?.email || "")}
                </p>
            </div>
        `;

        return;
    }

    // ==============================================
    // DASHBOARD ADMIN
    // ==============================================

    const total = stokAktif.length;

    const totalTerjual = transactions.length;

    const totalModal = stokAktif.reduce(
        (sum, item) => sum + Number(item.harga_modal || 0), 0
    );

    const totalOmzet = transactions.reduce(
        (sum, item) => sum + Number(item.total_bayar || 0), 0
    );

    const totalKeuntungan = transactions.reduce(
        (sum, item) => sum + Number(item.keuntungan || item.profit || 0), 0
    );

    const transaksiTerbaru = [...transactions]
        .sort((a, b) =>
            String(b.transaction_date || "").localeCompare(
                String(a.transaction_date || "")
            )
        )
        .slice(0, 5);

    // DATA GRAFIK 7 HARI
    const grafik = [];

    for (let i = 6; i >= 0; i--) {
        const tanggal = new Date();
        tanggal.setDate(tanggal.getDate() - i);

        const tanggalKey =
            tanggal.getFullYear() + "-" +
            String(tanggal.getMonth() + 1).padStart(2, "0") + "-" +
            String(tanggal.getDate()).padStart(2, "0");

        const omzet = transactions
            .filter(item =>
                String(item.transaction_date || "").slice(0, 10) === tanggalKey
            )
            .reduce(
                (sum, item) => sum + Number(item.total_bayar || 0),
                0
            );

        grafik.push({
            tanggal: tanggal.toLocaleDateString("id-ID", {
                day: "2-digit",
                month: "short"
            }),
            omzet
        });
    }

    const omzetMaksimal = Math.max(
        ...grafik.map(item => item.omzet),
        1
    );

    content.innerHTML = `
        <div class="page-heading">
            <h2>Dashboard</h2>
            <p>Ringkasan bisnis Diky Phone Store.</p>
        </div>

        <div class="stats-grid">
            <div class="stat-card">
                <p>Total Unit Aktif</p>
                <h2>${total}</h2>
            </div>

            <div class="stat-card">
                <p>Stok Tersedia</p>
                <h2>${tersedia.length}</h2>
            </div>

            <div class="stat-card">
                <p>Unit Terjual</p>
                <h2>${totalTerjual}</h2>
            </div>

            <div class="stat-card">
                <p>Total Transaksi</p>
                <h2>${transactions.length}</h2>
            </div>
        </div>

        <div class="stats-grid">
            <div class="stat-card">
                <p>Total Omzet</p>
                <h2 style="font-size:18px">
                    ${formatRupiah(totalOmzet)}
                </h2>
            </div>

            <div class="stat-card">
                <p>Total Keuntungan</p>
                <h2 style="font-size:18px">
                    ${formatRupiah(totalKeuntungan)}
                </h2>
            </div>

            <div class="stat-card">
                <p>Total Modal Stok Aktif</p>
                <h2 style="font-size:18px">
                    ${formatRupiah(totalModal)}
                </h2>
            </div>

            <div class="stat-card">
                <p>Rata-rata Penjualan</p>
                <h2 style="font-size:18px">
                    ${formatRupiah(
                        transactions.length
                        ? totalOmzet / transactions.length
                        : 0
                    )}
                </h2>
            </div>
        </div>

        <div class="panel">
            <h3>Grafik Penjualan 7 Hari</h3>

            ${
                transactions.length
                ? grafik.map(item => `
                    <div style="margin-bottom:17px">
                        <div style="
                            display:flex;
                            justify-content:space-between;
                            gap:10px;
                            font-size:13px;
                            margin-bottom:7px
                        ">
                            <span>${item.tanggal}</span>
                            <strong>${formatRupiah(item.omzet)}</strong>
                        </div>

                        <div style="
                            height:12px;
                            background:#263650;
                            border-radius:10px;
                            overflow:hidden
                        ">
                            <div style="
                                width:${item.omzet / omzetMaksimal * 100}%;
                                height:100%;
                                background:linear-gradient(90deg,#0284c7,#38bdf8);
                                border-radius:10px
                            "></div>
                        </div>
                    </div>
                `).join("")
                : `<div class="empty-state">
                    Belum ada data penjualan untuk ditampilkan.
                </div>`
            }
        </div>

        <div class="panel">
            <h3>Transaksi Terbaru</h3>

            ${
                transaksiTerbaru.length
                ? `
                    <div class="table-wrapper">
                        <table>
                            <thead>
                                <tr>
                                    <th>Invoice</th>
                                    <th>Tanggal</th>
                                    <th>Pelanggan</th>
                                    <th>Total Bayar</th>
                                    <th>Keuntungan</th>
                                    <th>Status</th>
                                </tr>
                            </thead>

                            <tbody>
                                ${transaksiTerbaru.map(item => `
                                    <tr>
                                        <td>${escapeHTML(item.invoice_no || "-")}</td>
                                        <td>${escapeHTML(formatTanggal(item.transaction_date))}</td>
                                        <td>${escapeHTML(item.customer_name || "-")}</td>
                                        <td>${formatRupiah(item.total_bayar)}</td>
                                        <td>${formatRupiah(item.keuntungan || item.profit)}</td>
                                        <td>${escapeHTML(item.payment_status || "-")}</td>
                                    </tr>
                                `).join("")}
                            </tbody>
                        </table>
                    </div>
                `
                : `<div class="empty-state">
                    Belum ada transaksi.
                </div>`
            }
        </div>

        <div class="panel">
            <h3>Informasi Sistem</h3>

            <p style="color:#94a3b8;font-size:14px">
                Sistem Diky Phone Store terhubung dengan Firebase.
            </p>

            <p style="color:#94a3b8;font-size:14px">
                Login sebagai: ${escapeHTML(currentUser?.email || "")}
            </p>
        </div>
    `;
}



// ==================================================
// 11. INVENTARIS
// ==================================================

function renderInventory() {
    const content = document.getElementById("page-content");
    if (!content) return;

    const isAdmin = currentRole === "admin";
    const keyword = String(searchQuery || "").toLowerCase();

    // ADMIN: SEMUA UNIT KECUALI TERJUAL
    // KARYAWAN: HANYA UNIT TERSEDIA
    const availableInventory = inventory.filter(item => {
        const status = String(item.status || "")
            .trim()
            .toLowerCase();

        if (isAdmin) {
            return status !== "terjual";
        }

        return status === "tersedia";
    });

    const filteredInventory = availableInventory.filter(item => {
        return [
            item.id_unit,
            item.merek,
            item.model,
            item.ram,
            item.storage,
            item.warna,
            item.imei_1,
            item.imei_2,
            item.serial_number
        ].some(value =>
            String(value || "").toLowerCase().includes(keyword)
        );
    });

    content.innerHTML = `
        <div class="page-header">
            <div>
                <h2>Inventaris</h2>
                <p>
                    ${isAdmin
                        ? "Kelola data inventaris handphone"
                        : "Daftar unit handphone yang tersedia"}
                </p>
            </div>

            ${isAdmin ? `
                <button class="primary-btn" id="addPhoneBtn">
                    + Tambah Unit
                </button>
            ` : ""}
        </div>

        <div class="table-container">
            <table>
                <thead>
                    <tr>
                        <th>ID Unit</th>
                        <th>Merek</th>
                        <th>Model</th>
                        <th>RAM</th>
                        <th>Storage</th>
                        <th>Warna</th>
                        ${isAdmin ? "<th>Harga Modal</th>" : ""}
                        <th>Harga Jual</th>
                        <th>Status</th>
                        ${isAdmin ? "<th>Aksi</th>" : ""}
                    </tr>
                </thead>

                <tbody>
                    ${
                        filteredInventory.length
                        ? filteredInventory.map(item => `
                            <tr>
                                <td>${escapeHTML(item.id_unit || "-")}</td>
                                <td>${escapeHTML(item.merek || "-")}</td>
                                <td>${escapeHTML(item.model || "-")}</td>
                                <td>${escapeHTML(item.ram || "-")}</td>
                                <td>${escapeHTML(item.storage || "-")}</td>
                                <td>${escapeHTML(item.warna || "-")}</td>

                                ${isAdmin ? `
                                    <td>${formatRupiah(item.harga_modal)}</td>
                                ` : ""}

                                <td>${formatRupiah(item.harga_jual_target)}</td>
                                <td>${escapeHTML(item.status || "-")}</td>

                                ${isAdmin ? `
                                    <td>
                                        <button class="edit-btn"
                                            data-edit="${escapeHTML(item.firestore_id)}">
                                            Edit
                                        </button>

                                        <button class="delete-btn"
                                            data-delete="${escapeHTML(item.firestore_id)}">
                                            Hapus
                                        </button>
                                    </td>
                                ` : ""}
                            </tr>
                        `).join("")
                        : `
                            <tr>
                                <td colspan="${isAdmin ? 10 : 8}"
                                    style="text-align:center">
                                    ${keyword
                                        ? "Data tidak ditemukan."
                                        : "Belum ada unit tersedia."}
                                </td>
                            </tr>
                        `
                    }
                </tbody>
            </table>
        </div>
    `;

    // AKSI ADMIN SAJA
    if (isAdmin) {

        document.getElementById("addPhoneBtn")
            ?.addEventListener("click", showAddPhoneForm);

        content.querySelectorAll("[data-edit]").forEach(button => {
            button.addEventListener("click", () => {
                showEditPhoneForm(button.dataset.edit);
            });
        });

        content.querySelectorAll("[data-delete]").forEach(button => {
            button.addEventListener("click", () => {
                deleteInventory(button.dataset.delete);
            });
        });
    }
}


// ==================================================
// 12. TAMBAH DAN EDIT UNIT
// ==================================================

function showAddPhoneForm() {
    if (currentRole !== "admin") {
        alert("Akses ditolak. Khusus admin.");
        return;
    }

    editingInventoryId = null;
    selectedPhoto = null;

    if (previewURL) {
        URL.revokeObjectURL(previewURL);
        previewURL = null;
    }

    showPhoneForm();
}

function showEditPhoneForm(id) {
    if (currentRole !== "admin") {
        alert("Akses ditolak. Khusus admin.");
        return;
    }

    const item = inventory.find(data =>
        data.firestore_id === id
    );

    if (!item) {
        alert("Data inventaris tidak ditemukan.");
        return;
    }

    editingInventoryId = id;
    selectedPhoto = null;

    if (previewURL) {
        URL.revokeObjectURL(previewURL);
        previewURL = null;
    }

    showPhoneForm(item);
}

function showPhoneForm(item = {}) {
    if (currentRole !== "admin") {
        alert("Akses ditolak. Khusus admin.");
        return;
    }

    const content = document.getElementById("page-content");
    if (!content) return;

    const fields = [
        ["id_unit", "ID Unit"],
        ["merek", "Merek"],
        ["model", "Model"],
        ["ram", "RAM"],
        ["storage", "Storage"],
        ["warna", "Warna"],
        ["imei_1", "IMEI 1"],
        ["imei_2", "IMEI 2"],
        ["serial_number", "Serial Number"],
        ["kondisi_fisik", "Kondisi Fisik"],
        ["kondisi_layar", "Kondisi Layar"],
        ["battery_health", "Battery Health"],
        ["kelengkapan", "Kelengkapan"],
        ["catatan", "Catatan"],
        ["harga_modal", "Harga Modal"],
        ["harga_jual_target", "Harga Jual Target"],
        ["status", "Status"],
        ["tanggal_masuk", "Tanggal Masuk"],
        ["sumber_pembelian", "Sumber Pembelian"]
    ];

    content.innerHTML = `
        <div class="page-header">
            <div>
                <h2>${editingInventoryId ? "Edit Unit" : "Tambah Unit"}</h2>
                <p>Lengkapi informasi inventaris handphone</p>
            </div>
        </div>

        <form id="phoneForm">
            <div class="form-grid">
                ${fields.map(([name, label]) => `
                    <div class="form-group">
                        <label for="${name}">${label}</label>

                        ${
                            name === "status"
                            ? `
                                <select id="${name}" name="${name}">
                                    <option value="tersedia"
                                        ${String(item.status || "tersedia").toLowerCase() === "tersedia" ? "selected" : ""}>
                                        Tersedia
                                    </option>
                                    <option value="terjual"
                                        ${String(item.status || "").toLowerCase() === "terjual" ? "selected" : ""}>
                                        Terjual
                                    </option>
                                </select>
                            `
                            : `
                                <input
                                    id="${name}"
                                    name="${name}"
                                    type="${
                name === "tanggal_masuk"
                  ? "date"
                  : "text"
                  }"
                  inputmode="${
                name === "harga_modal" || name === "harga_jual_target"
                ? "numeric"
                : "text"
                 }"
                                    value="${escapeHTML(item[name] ?? "")}"
                                    ${name === "id_unit" ? "required" : ""}
                                >
                            `
                        }
                    </div>
                `).join("")}
            </div>

            <div class="form-group">
                <label for="foto">Foto Handphone</label>
                <input type="file" id="foto" accept="image/*">
                <div id="photoPreview"></div>
            </div>

            <div id="drive-status"></div>
            <div id="formMessage"></div>

            <button type="button" class="secondary-btn"
                id="connectDriveBtn">
                Hubungkan Google Drive
            </button>

            <button type="submit" class="primary-btn" id="savePhoneBtn">
                ${editingInventoryId ? "Simpan Perubahan" : "Simpan Unit"}
            </button>

            <button type="button" class="secondary-btn" id="cancelPhoneBtn">
                Batal
            </button>
        </form>
    `;

    document.getElementById("connectDriveBtn")
        .addEventListener("click", connectGoogleDrive);

    document.getElementById("cancelPhoneBtn")
        .addEventListener("click", () => {
            selectedPhoto = null;

            if (previewURL) {
                URL.revokeObjectURL(previewURL);
                previewURL = null;
            }

            editingInventoryId = null;
            currentPage = "inventaris";
            renderPage();
        });

    document.getElementById("phoneForm")
        .addEventListener("submit", savePhone);

    document.getElementById("foto")
        .addEventListener("change", handlePhotoSelect);
        // FORMAT HARGA RUPIAH
["harga_modal", "harga_jual_target"].forEach(id => {
    const input = document.getElementById(id);
    if (!input) return;

    input.value = input.value
        ? Number(input.value).toLocaleString("id-ID")
        : "";

    input.addEventListener("input", () => {
        const angka = input.value.replace(/\D/g, "");

        input.value = angka
            ? Number(angka).toLocaleString("id-ID")
            : "";
    });
});
}
// ==================================================
// 13. PILIH FOTO
// ==================================================

function handlePhotoSelect(event) {
    const file = event.target.files[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
        alert("File harus berupa gambar.");
        event.target.value = "";
        return;
    }

    selectedPhoto = file;

    if (previewURL) {
        URL.revokeObjectURL(previewURL);
    }

    previewURL = URL.createObjectURL(file);

    document.getElementById("photoPreview").innerHTML = `
        <img
            src="${previewURL}"
            alt="Preview foto"
            style="width:150px;margin-top:10px;border-radius:8px"
        >
    `;
}


// ==================================================
// 14. SIMPAN UNIT
// ==================================================

async function savePhone(event) {
    event.preventDefault();

    // KHUSUS ADMIN
    if (currentRole !== "admin") {
        alert("Akses ditolak. Hanya admin yang boleh menyimpan inventaris.");
        return;
    }

    if (isSaving) return;

    const form = document.getElementById("phoneForm");
    if (!form) return;

    const formData = new FormData(form);
    const data = {};

    for (const [key, value] of formData.entries()) {
        data[key] = value.trim();
    }

    data.harga_modal = Number(
    String(data.harga_modal || "0").replace(/\./g, "")
      );

data.harga_jual_target = Number(
    String(data.harga_jual_target || "0").replace(/\./g, "")
      );

    data.status = String(data.status || "tersedia")
        .trim()
        .toLowerCase();

    if (!["tersedia", "terjual"].includes(data.status)) {
        alert("Status inventaris tidak valid.");
        return;
    }

    const duplicate = inventory.find(item =>
        item.id_unit === data.id_unit &&
        item.firestore_id !== editingInventoryId
    );

    if (duplicate) {
        alert("ID Unit sudah digunakan.");
        return;
    }

    isSaving = true;

    const saveButton = document.getElementById("savePhoneBtn");
    const message = document.getElementById("formMessage");

    if (saveButton) {
        saveButton.disabled = true;
        saveButton.textContent = "Menyimpan...";
    }

    try {
        let fotoDriveId = "";

        if (editingInventoryId) {
            const oldItem = inventory.find(item =>
                item.firestore_id === editingInventoryId
            );

            fotoDriveId = oldItem?.foto_drive_id || "";
        }

        if (selectedPhoto) {
            const uploadedFile = await uploadDrivePhoto(selectedPhoto);
            fotoDriveId = uploadedFile.id;
        }

        data.foto_drive_id = fotoDriveId;

        if (editingInventoryId) {
            data.updated_at = serverTimestamp();

            await updateDoc(
                doc(db, INVENTORY_COLLECTION, editingInventoryId),
                data
            );

            alert("Data inventaris berhasil diperbarui.");

        } else {
            data.created_by = auth.currentUser?.email || "";
            data.created_at = serverTimestamp();
            data.updated_at = serverTimestamp();

            await addDoc(
                collection(db, INVENTORY_COLLECTION),
                data
            );

            alert("Unit berhasil ditambahkan.");
        }

        selectedPhoto = null;

        if (previewURL) {
            URL.revokeObjectURL(previewURL);
            previewURL = null;
        }

        editingInventoryId = null;
        currentPage = "inventaris";

        await loadInventory();

    } catch (error) {
        console.error("Gagal menyimpan inventaris:", error);

        if (message) {
            message.textContent = "Gagal menyimpan: " + error.message;
        }

        if (saveButton) {
            saveButton.disabled = false;
            saveButton.textContent = "Coba Lagi";
        }

    } finally {
        isSaving = false;
    }
}

// ==================================================
// 15. HAPUS UNIT
// ==================================================

async function deleteInventory(id) {

    // KHUSUS ADMIN
    if (currentRole !== "admin") {
        alert("Akses ditolak. Hanya admin yang boleh menghapus inventaris.");
        return;
    }

    if (isDeleting) return;

    const konfirmasi = confirm(
        "Yakin ingin menghapus unit ini?\nData yang dihapus tidak bisa dikembalikan."
    );

    if (!konfirmasi) return;

    isDeleting = true;

    try {
        await deleteDoc(
            doc(db, INVENTORY_COLLECTION, id)
        );

        inventory = inventory.filter(item =>
            item.firestore_id !== id
        );

        alert("Data inventaris berhasil dihapus.");

        currentPage = "inventaris";
        renderPage();

    } catch (error) {
        console.error("Gagal menghapus inventaris:", error);
        alert("Gagal menghapus data: " + error.message);

    } finally {
        isDeleting = false;
    }
}



// ==================================================
// 16. LAPORAN DAN DATA PELANGGAN
// ==================================================

function renderComingSoon(page) {
    const content = document.getElementById("page-content");
    if (!content) return;

    // ==============================================
    // DATA PELANGGAN
    // ==============================================

    if (page === "pelanggan") {
        const daftar = new Map();

        transactions.forEach(item => {
            const nama = String(item.customer_name || "Tanpa Nama").trim();
            const telepon = String(item.customer_phone || "-").trim();

            const key = telepon !== "-"
                ? telepon
                : nama.toLowerCase();

            if (!daftar.has(key)) {
                daftar.set(key, {
                    nama,
                    telepon,
                    jumlah: 0,
                    total: 0,
                    transaksi: []
                });
            }

            const pelanggan = daftar.get(key);
            pelanggan.jumlah++;
            pelanggan.total += Number(item.total_bayar || 0);
            pelanggan.transaksi.push(item);
        });

        const pelangganList = [...daftar.values()]
            .sort((a, b) => b.total - a.total);

        content.innerHTML = `
            <div class="page-heading">
                <h2>Data Pelanggan</h2>
                <p>Database pelanggan otomatis dari transaksi penjualan.</p>
            </div>

            <div class="stats-grid">
                <div class="stat-card">
                    <p>Total Pelanggan</p>
                    <h2>${pelangganList.length}</h2>
                </div>

                <div class="stat-card">
                    <p>Total Transaksi</p>
                    <h2>${transactions.length}</h2>
                </div>

                <div class="stat-card">
                    <p>Total Belanja Pelanggan</p>
                    <h2 style="font-size:18px">
                        ${formatRupiah(
                            pelangganList.reduce(
                                (sum, item) => sum + item.total, 0
                            )
                        )}
                    </h2>
                </div>
            </div>

            <div class="panel">
                <h3>Daftar Pelanggan</h3>

                <input
                    type="text"
                    id="customer-search"
                    class="form-input"
                    placeholder="Cari nama atau nomor HP pelanggan..."
                    style="margin-bottom:15px"
                >

                <div id="customer-results"></div>
            </div>
        `;

        const results = document.getElementById("customer-results");
        const search = document.getElementById("customer-search");

        function tampilkanPelanggan(keyword = "") {
            const hasil = pelangganList.filter(item =>
                item.nama.toLowerCase().includes(keyword) ||
                item.telepon.toLowerCase().includes(keyword)
            );

            results.innerHTML = hasil.length
                ? `
                    <div class="table-wrapper">
                        <table>
                            <thead>
                                <tr>
                                    <th>Nama Pelanggan</th>
                                    <th>Nomor HP</th>
                                    <th>Jumlah Pembelian</th>
                                    <th>Total Belanja</th>
                                    <th>Riwayat Terakhir</th>
                                </tr>
                            </thead>

                            <tbody>
                                ${hasil.map(item => {
                                    const index = pelangganList.indexOf(item);

                                    const terakhir = [...item.transaksi].sort(
                                        (a, b) =>
                                            String(b.transaction_date || "")
                                            .localeCompare(
                                                String(a.transaction_date || "")
                                            )
                                    )[0];

                                    return `
                                        <tr>
                                            <td>
                                                <button
                                                    class="primary-btn"
                                                    type="button"
                                                    data-customer-index="${index}"
                                                >
                                                    ${escapeHTML(item.nama)}
                                                </button>
                                            </td>

                                            <td>${escapeHTML(item.telepon)}</td>
                                            <td>${item.jumlah} kali</td>
                                            <td>${formatRupiah(item.total)}</td>
                                            <td>${escapeHTML(
                                                formatTanggal(terakhir?.transaction_date)
                                            )}</td>
                                        </tr>
                                    `;
                                }).join("")}
                            </tbody>
                        </table>
                    </div>

                    <div id="customer-detail"></div>
                `
                : `<div class="empty-state">Pelanggan tidak ditemukan.</div>`;

            results.querySelectorAll("[data-customer-index]")
                .forEach(button => {
                    button.addEventListener("click", () => {
                        const index = Number(button.dataset.customerIndex);
                        const pelanggan = pelangganList[index];

                        const detail =
                            document.getElementById("customer-detail");

                        const riwayat = [...pelanggan.transaksi].sort(
                            (a, b) =>
                                String(b.transaction_date || "")
                                .localeCompare(
                                    String(a.transaction_date || "")
                                )
                        );

                        detail.innerHTML = `
                            <div class="panel" style="margin-top:20px">
                                <h3>Detail Pelanggan</h3>

                                <p><strong>Nama:</strong>
                                    ${escapeHTML(pelanggan.nama)}
                                </p>

                                <p><strong>Nomor HP:</strong>
                                    ${escapeHTML(pelanggan.telepon)}
                                </p>

                                <p><strong>Total Pembelian:</strong>
                                    ${pelanggan.jumlah} kali
                                </p>

                                <p><strong>Total Belanja:</strong>
                                    ${formatRupiah(pelanggan.total)}
                                </p>

                                <h3 style="margin-top:20px">
                                    Riwayat Pembelian
                                </h3>

                                <div class="table-wrapper">
                                    <table>
                                        <thead>
                                            <tr>
                                                <th>Invoice</th>
                                                <th>Tanggal</th>
                                                <th>Handphone</th>
                                                <th>Total Bayar</th>
                                                <th>Status Pembayaran</th>
                                            </tr>
                                        </thead>

                                        <tbody>
                                            ${riwayat.map(item => `
                                                <tr>
                                                    <td>${escapeHTML(item.invoice_no || "-")}</td>
                                                    <td>${escapeHTML(formatTanggal(item.transaction_date))}</td>
                                                    <td>
                                                        ${escapeHTML(item.merek || "")}
                                                        ${escapeHTML(item.model || "")}
                                                    </td>
                                                    <td>${formatRupiah(item.total_bayar)}</td>
                                                    <td>${escapeHTML(item.payment_status || "-")}</td>
                                                </tr>
                                            `).join("")}
                                        </tbody>
                                    </table>
                                </div>

                                <button
                                    class="secondary-btn"
                                    type="button"
                                    id="close-customer-detail"
                                    style="margin-top:15px"
                                >
                                    Tutup Detail
                                </button>
                            </div>
                        `;

                        document.getElementById("close-customer-detail")
                            .addEventListener("click", () => {
                                detail.innerHTML = "";
                            });
                    });
                });
        }

        search.addEventListener("input", () => {
            tampilkanPelanggan(search.value.trim().toLowerCase());
        });

        tampilkanPelanggan();
        return;
    }


    // ==============================================
    // LAPORAN KEUANGAN
    // ==============================================

    if (page === "laporan") {
        // STOK AKTIF: SEMUA UNIT YANG BELUM TERJUAL
        const stokAktif = inventory.filter(item =>
            String(item.status || "").trim().toLowerCase() !== "terjual"
        );

        const tersedia = stokAktif.filter(item =>
            String(item.status || "").trim().toLowerCase() === "tersedia"
        );

        // JUMLAH UNIT TERJUAL DARI RIWAYAT TRANSAKSI
        const jumlahTerjual = transactions.length;

        // TOTAL MODAL STOK AKTIF
        const totalModal = stokAktif.reduce(
            (sum, item) => sum + Number(item.harga_modal || 0), 0
        );

        const totalPenjualan = transactions.reduce(
            (sum, item) => sum + Number(item.total_bayar || 0), 0
        );

        const totalModalTerjual = transactions.reduce(
            (sum, item) => sum + Number(item.harga_modal || 0), 0
        );

        const totalKeuntungan = transactions.reduce(
            (sum, item) => sum + Number(item.keuntungan || 0), 0
        );

        const transaksiLunas = transactions.filter(item =>
            String(item.payment_status || "").trim().toLowerCase() === "lunas"
        );

        const transaksiBelumLunas = transactions.filter(item =>
            String(item.payment_status || "").trim().toLowerCase() === "belum_lunas"
        );

        const totalLunas = transaksiLunas.reduce(
            (sum, item) => sum + Number(item.total_bayar || 0), 0
        );

        const totalBelumLunas = transaksiBelumLunas.reduce(
            (sum, item) => sum + Number(item.total_bayar || 0), 0
        );

        content.innerHTML = `
            <div class="page-heading">
                <h2>Laporan Keuangan</h2>
                <p>Ringkasan inventaris dan transaksi Diky Phone Store.</p>
            </div>

            <div class="stats-grid">
                <div class="stat-card">
                    <p>Total Unit Aktif</p>
                    <h2>${stokAktif.length}</h2>
                </div>

                <div class="stat-card">
                    <p>Stok Tersedia</p>
                    <h2>${tersedia.length}</h2>
                </div>

                <div class="stat-card">
                    <p>Unit Terjual</p>
                    <h2>${jumlahTerjual}</h2>
                </div>

                <div class="stat-card">
                    <p>Total Modal Inventaris Aktif</p>
                    <h2 style="font-size:18px">
                        ${formatRupiah(totalModal)}
                    </h2>
                </div>
            </div>

            <div class="stats-grid">
                <div class="stat-card">
                    <p>Total Penjualan Aktual</p>
                    <h2 style="font-size:18px">
                        ${formatRupiah(totalPenjualan)}
                    </h2>
                </div>

                <div class="stat-card">
                    <p>Modal Unit Terjual</p>
                    <h2 style="font-size:18px">
                        ${formatRupiah(totalModalTerjual)}
                    </h2>
                </div>

                <div class="stat-card">
                    <p>Total Keuntungan</p>
                    <h2 style="font-size:18px">
                        ${formatRupiah(totalKeuntungan)}
                    </h2>
                </div>
            </div>

            <div class="stats-grid">
                <div class="stat-card">
                    <p>Transaksi Lunas</p>
                    <h2>${transaksiLunas.length}</h2>
                    <p>${formatRupiah(totalLunas)}</p>
                </div>

                <div class="stat-card">
                    <p>Transaksi Belum Lunas</p>
                    <h2>${transaksiBelumLunas.length}</h2>
                    <p>${formatRupiah(totalBelumLunas)}</p>
                </div>
            </div>

            <div class="panel">
                <h3>Rincian Transaksi</h3>

                <div class="table-wrapper">
                    <table>
                        <thead>
                            <tr>
                                <th>Invoice</th>
                                <th>Tanggal</th>
                                <th>Pelanggan</th>
                                <th>Total Bayar</th>
                                <th>Keuntungan</th>
                                <th>Status</th>
                            </tr>
                        </thead>

                        <tbody>
                            ${
                                transactions.length
                                ? transactions.map(item => `
                                    <tr>
                                        <td>${escapeHTML(item.invoice_no || "-")}</td>
                                        <td>${escapeHTML(formatTanggal(item.transaction_date))}</td>
                                        <td>${escapeHTML(item.customer_name || "-")}</td>
                                        <td>${formatRupiah(item.total_bayar)}</td>
                                        <td>${formatRupiah(item.keuntungan)}</td>
                                        <td>${escapeHTML(item.payment_status || "-")}</td>
                                    </tr>
                                `).join("")
                                : `
                                    <tr>
                                        <td colspan="6" style="text-align:center">
                                            Belum ada transaksi.
                                        </td>
                                    </tr>
                                `
                            }
                        </tbody>
                    </table>
                </div>
            </div>

            <div class="panel">
                <h3>Rincian Stok Inventaris</h3>

                <p>Total stok aktif: ${stokAktif.length} unit</p>
                <p>Total stok tersedia: ${tersedia.length} unit</p>
                <p>Total unit terjual: ${jumlahTerjual} unit</p>

                <p style="color:#94a3b8;font-size:13px;margin-top:12px">
                    Unit terjual tidak ditampilkan sebagai stok aktif,
                    tetapi riwayat penjualan dan keuntungannya tetap disimpan.
                </p>
            </div>
        `;

        return;
    }


    // ==============================================
    // MENU LAINNYA
    // ==============================================

    const titles = {
        transaksi: "Transaksi",
        pelanggan: "Pelanggan"
    };

    content.innerHTML = `
        <div class="page-heading">
            <h2>${titles[page] || escapeHTML(page)}</h2>
            <p>Menu sedang dalam pengembangan.</p>
        </div>
    `;
}



// ==================================================
// 17. STATUS LOGIN FIREBASE
// ==================================================

const ADMIN_UID = "z7ukTV7aizLvQpik01CaYcPQUHJ2";

const KARYAWAN_UID = "AvBBJfQyGfRNGWP7Wpu9wxeS31W2";

onAuthStateChanged(auth, user => {
    if (user) {
        currentUser = user;

        if (user.uid === ADMIN_UID) {
            currentRole = "admin";

        } else if (user.uid === KARYAWAN_UID) {
            currentRole = "karyawan";

        } else {
            currentUser = null;
            currentRole = null;

            alert("Akun ini tidak memiliki akses ke aplikasi.");

            signOut(auth);
            return;
        }

        showDashboard();

    } else {
        currentUser = null;
        currentRole = null;
        inventory = [];
        transactions = [];
        currentPage = "dashboard";

        showLogin();
    }
});


// ==================================================
// 18. FORM TRANSAKSI PENJUALAN
// ==================================================

function showTransactionForm() {
    const content = document.getElementById("page-content");

    if (!content || !selectedInventoryItem) return;

    const item = selectedInventoryItem;

    content.innerHTML = `
        <div class="page-heading">
            <h2>Form Penjualan</h2>
            <p>Lengkapi data transaksi pelanggan.</p>
        </div>

        <div class="panel">
            <h3>Unit Handphone</h3>

            <p>Merek: ${escapeHTML(item.merek || "-")}</p>
            <p>Model: ${escapeHTML(item.model || "-")}</p>
            <p>ID Unit: ${escapeHTML(item.id_unit || "-")}</p>
            <p>IMEI 1: ${escapeHTML(item.imei_1 || "-")}</p>
            <p>IMEI 2: ${escapeHTML(item.imei_2 || "-")}</p>
            <p>${currentRole === "admin" ? `
            <p>Harga Modal: ${formatRupiah(item.harga_modal)}</p>
` : ""} ${formatRupiah(item.harga_modal)}</p>
            <p>Harga Jual Target: ${formatRupiah(item.harga_jual_target)}</p>
        </div>

        <div class="panel">
            <form id="transaction-form">

                <div class="form-group">
                    <label>Nama Pelanggan</label>
                    <input
                        class="form-input"
                        id="customer-name"
                        required
                        placeholder="Nama pelanggan"
                    >
                </div>

                <div class="form-group">
                    <label>Nomor Telepon</label>
                    <input
                        class="form-input"
                        id="customer-phone"
                        type="tel"
                        required
                        placeholder="Nomor telepon pelanggan"
                    >
                </div>

                <div class="form-group">
                    <label>Harga Jual Aktual</label>
                    <input
                        class="form-input"
                        id="sale-price"
                        type="number"
                        min="0"
                        value="${Number(item.harga_jual_target || 0)}"
                        required
                    >
                </div>

                <div class="form-group">
                    <label>Diskon</label>
                    <input
                        class="form-input"
                        id="sale-discount"
                        type="number"
                        min="0"
                        value="0"
                    >
                </div>

                <div class="form-group">
                    <label>Metode Pembayaran</label>
                    <select class="form-input" id="payment-method" required>
                        <option value="Tunai">Tunai</option>
                        <option value="Transfer Bank">Transfer Bank</option>
                        <option value="QRIS">QRIS</option>
                        <option value="E-Wallet">E-Wallet</option>
                    </select>
                </div>

                <div class="form-group">
                    <label>Status Pembayaran</label>
                    <select class="form-input" id="payment-status" required>
                        <option value="lunas">Lunas</option>
                        <option value="belum_lunas">Belum Lunas</option>
                    </select>
                </div>

                <div class="form-group">
                    <label>Tanggal Transaksi</label>
                    <input
                        class="form-input"
                        id="transaction-date"
                        type="date"
                        value="${new Date().toISOString().slice(0, 10)}"
                        required
                    >
                </div>

                <div class="panel">
                    <p>Total Setelah Diskon</p>
                    <h2 id="sale-total">Rp0</h2>

                    <p>Estimasi Keuntungan</p>
                    <h3 id="sale-profit">Rp0</h3>
                </div>

                <div id="transaction-message"></div>

                <button
                    type="submit"
                    class="primary-btn"
                    id="save-transaction-button"
                >
                    Simpan Transaksi
                </button>

                <button
                    type="button"
                    class="secondary-btn"
                    id="cancel-transaction-button"
                >
                    Batal
                </button>

            </form>
        </div>
    `;

    const salePrice = document.getElementById("sale-price");
    const discount = document.getElementById("sale-discount");

    function updateSaleCalculation() {
        const harga = Number(salePrice.value || 0);
        const potongan = Number(discount.value || 0);

        const total = Math.max(0, harga - potongan);
        const profit = total - Number(item.harga_modal || 0);

        document.getElementById("sale-total").textContent =
            formatRupiah(total);

        document.getElementById("sale-profit").textContent =
            formatRupiah(profit);
    }

    salePrice.addEventListener("input", updateSaleCalculation);
    discount.addEventListener("input", updateSaleCalculation);

    updateSaleCalculation();

    document.getElementById("cancel-transaction-button")
        .addEventListener("click", () => {
            selectedInventoryItem = null;
            currentPage = "transaksi";
            renderTransactions();
        });

    document.getElementById("transaction-form")
        .addEventListener("submit", saveTransaction);
}



// ==================================================
// 19. SIMPAN TRANSAKSI
// ==================================================

async function saveTransaction(event) {
    event.preventDefault();

    if (isSavingTransaction) return;

    const item = selectedInventoryItem;
    const user = auth.currentUser;

    if (!user) {
        alert("Silakan login kembali.");
        return;
    }

    if (!item || !item.firestore_id) {
        alert("Unit transaksi tidak ditemukan.");
        return;
    }

    const customerName =
        document.getElementById("customer-name").value.trim();

    const customerPhone =
        document.getElementById("customer-phone").value.trim();

    const salePrice =
        Number(document.getElementById("sale-price").value || 0);

    const discount =
        Number(document.getElementById("sale-discount").value || 0);

    const paymentMethod =
        document.getElementById("payment-method").value;

    const paymentStatus =
        document.getElementById("payment-status").value;

    const transactionDate =
        document.getElementById("transaction-date").value;

    const total = salePrice - discount;
    const cost = Number(item.harga_modal || 0);
    const profit = total - cost;

    if (!customerName || !customerPhone || !transactionDate) {
        alert("Lengkapi data pelanggan dan tanggal transaksi.");
        return;
    }

    if (!Number.isFinite(salePrice) || salePrice <= 0) {
        alert("Harga jual harus lebih dari 0.");
        return;
    }

    if (
        !Number.isFinite(discount) ||
        discount < 0 ||
        discount > salePrice
    ) {
        alert("Diskon tidak boleh melebihi harga jual.");
        return;
    }

    if (
        String(item.status || "").trim().toLowerCase() !== "tersedia"
    ) {
        alert("Unit ini tidak lagi tersedia untuk dijual.");
        return;
    }

    const button =
        document.getElementById("save-transaction-button");

    const message =
        document.getElementById("transaction-message");

    isSavingTransaction = true;

    if (button) {
        button.disabled = true;
        button.textContent = "Menyimpan transaksi...";
    }

    try {
        const invoiceNumber = generateInvoiceNumber();

        const inventoryRef = doc(
            db,
            INVENTORY_COLLECTION,
            item.firestore_id
        );

        const transactionRef = doc(
            collection(db, TRANSACTIONS_COLLECTION)
        );

        const transactionData = {
            invoice_no: invoiceNumber,

            inventory_firestore_id: item.firestore_id,
            id_unit: item.id_unit || "",

            merek: item.merek || "",
            model: item.model || "",

            imei_1: item.imei_1 || "",
            imei_2: item.imei_2 || "",

            customer_name: customerName,
            customer_phone: customerPhone,

            harga_modal: cost,
            harga_jual: salePrice,
            diskon: discount,
            total_bayar: total,
            keuntungan: profit,

            payment_method: paymentMethod,
            payment_status: paymentStatus,

            transaction_date: transactionDate,

            created_by: user.email || "",
            created_by_uid: user.uid,
            created_at: serverTimestamp()
        };

        await runTransaction(db, async firestoreTransaction => {
            const inventorySnapshot =
                await firestoreTransaction.get(inventoryRef);

            if (!inventorySnapshot.exists()) {
                throw new Error("Data unit tidak ditemukan.");
            }

            const liveItem = inventorySnapshot.data();

            if (
                String(liveItem.status || "").trim().toLowerCase() !== "tersedia"
            ) {
                throw new Error("Unit sudah tidak tersedia.");
            }

            firestoreTransaction.update(inventoryRef, {
                status: "terjual",
                updated_at: serverTimestamp()
            });

            firestoreTransaction.set(
                transactionRef,
                transactionData
            );
        });

        alert(
            "Transaksi berhasil disimpan.\nNomor invoice: " +
            invoiceNumber
        );

        selectedInventoryItem = null;
        currentPage = "transaksi";

        await loadInventory();
        await loadTransactions();

    } catch (error) {
        console.error("Gagal menyimpan transaksi:", error);

        if (message) {
            message.textContent =
                "Gagal menyimpan transaksi: " + error.message;
        }

        if (button) {
            button.disabled = false;
            button.textContent = "Coba Lagi";
        }

    } finally {
        isSavingTransaction = false;
    }
}

// ==================================================
// 20. MEMUAT DATA TRANSAKSI
// ==================================================

async function loadTransactions() {
    try {
        const transaksiCollection = collection(
            db,
            TRANSACTIONS_COLLECTION
        );

        let transaksiQuery;

        if (currentRole === "admin") {

            transaksiQuery = query(transaksiCollection);

        } else if (currentRole === "karyawan") {

            const awalHari = new Date();
            awalHari.setHours(0, 0, 0, 0);

            const besok = new Date(awalHari);
            besok.setDate(besok.getDate() + 1);

            transaksiQuery = query(
                transaksiCollection,
                where("created_by_uid", "==", currentUser.uid),
                where("created_at", ">=", awalHari),
                where("created_at", "<", besok)
            );

        } else {
            transactions = [];
            return;
        }

        const snapshot = await getDocs(transaksiQuery);

        transactions = snapshot.docs.map(document => ({
            firestore_id: document.id,
            ...document.data()
        }));

    } catch (error) {
        console.error("Gagal memuat transaksi:", error);
        transactions = [];

        alert("Gagal memuat transaksi: " + error.message);
    }
}

// ==================================================
// 21. RIWAYAT TRANSAKSI
// ==================================================

function renderTransactionHistory() {
    const content = document.getElementById("page-content");

    if (!content) return;

    const sortedTransactions = [...transactions].sort((a, b) => {
        return new Date(b.transaction_date) -
            new Date(a.transaction_date);
    });

    content.innerHTML = `
        <div class="page-heading">
            <h2>Riwayat Transaksi</h2>
            <p>Daftar seluruh penjualan Diky Phone Store.</p>
        </div>

        <div class="panel">
            <h3>Total Transaksi: ${sortedTransactions.length}</h3>

            <button
                class="secondary-btn"
                id="back-to-transactions"
                type="button"
            >
                Kembali ke Transaksi
            </button>
        </div>

        ${
            sortedTransactions.length
            ? sortedTransactions.map(transaction => `
                <div class="panel" style="margin-bottom:15px">
                    <h3>${escapeHTML(transaction.invoice_no || "-")}</h3>

                    <p>Tanggal: ${escapeHTML(formatTanggal(transaction.transaction_date))}</p>
                    <p>Pelanggan: ${escapeHTML(transaction.customer_name || "-")}</p>
                    <p>Telepon: ${escapeHTML(transaction.customer_phone || "-")}</p>

                    <p>Unit:
                        ${escapeHTML(transaction.merek || "")}
                        ${escapeHTML(transaction.model || "")}
                    </p>

                    <p>Total: ${formatRupiah(transaction.total_bayar)}</p>

                    <p>Keuntungan: ${formatRupiah(transaction.keuntungan)}</p>

                    <p>Status Pembayaran:
                        ${escapeHTML(transaction.payment_status || "-")}
                    </p>

                    <button
                        class="primary-btn"
                        type="button"
                        data-print-invoice="${escapeHTML(transaction.firestore_id)}"
                        style="margin-top:12px"
                    >
                        Download Invoice PDF
                    </button>
                </div>
            `).join("")
            : `
                <div class="panel">
                    <p>Belum ada transaksi.</p>
                </div>
            `
        }
    `;

    document.getElementById("back-to-transactions")
        .addEventListener("click", () => {
            currentPage = "transaksi";
            renderTransactions();
        });

    content.querySelectorAll("[data-print-invoice]")
        .forEach(button => {
            button.addEventListener("click", () => {
                printTransactionInvoice(
                    button.dataset.printInvoice
                );
            });
        });
}



// ==================================================
// 22. DOWNLOAD / CETAK INVOICE PDF
// ==================================================

function printTransactionInvoice(transactionId) {
    const transaction = transactions.find(item =>
        item.firestore_id === transactionId
    );

    if (!transaction) {
        alert("Data transaksi tidak ditemukan.");
        return;
    }

    const invoiceWindow = window.open("", "_blank");

    if (!invoiceWindow) {
        alert("Popup diblokir. Izinkan popup untuk aplikasi ini.");
        return;
    }

    const nomorInvoice = escapeHTML(
        transaction.invoice_no || "-"
    );

    invoiceWindow.document.write(`
        <!DOCTYPE html>
        <html lang="id">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">

            <title>Invoice ${nomorInvoice}</title>

            <style>
                body {
                    font-family: Arial, sans-serif;
                    padding: 30px;
                    color: #222;
                    max-width: 750px;
                    margin: auto;
                }

                h1, .center {
                    text-align: center;
                }

                .header {
                    border-bottom: 2px solid #222;
                    padding-bottom: 15px;
                    margin-bottom: 25px;
                }

                table {
                    width: 100%;
                    border-collapse: collapse;
                    margin-top: 20px;
                }

                td {
                    padding: 12px;
                    border-bottom: 1px solid #ddd;
                }

                .right {
                    text-align: right;
                }

                .total {
                    font-weight: bold;
                }

                .footer {
                    text-align: center;
                    margin-top: 50px;
                }

                .print-btn {
                    display: block;
                    margin: 25px auto;
                    padding: 12px 25px;
                    background: #0284c7;
                    color: white;
                    border: none;
                    border-radius: 6px;
                    font-size: 16px;
                }

                @media print {
                    .print-btn {
                        display: none;
                    }

                    body {
                        padding: 0;
                    }
                }
            </style>
        </head>

        <body>

            <div class="header center">
                <h1>DIKY PHONE STORE</h1>
                <p>INVOICE PENJUALAN HANDPHONE</p>
            </div>

            <p><strong>Nomor Invoice:</strong> ${nomorInvoice}</p>

            <p>
                <strong>Tanggal:</strong>
                ${escapeHTML(formatTanggal(transaction.transaction_date))}
            </p>

            <hr>

            <h3>Data Pelanggan</h3>

            <p>Nama: ${escapeHTML(transaction.customer_name || "-")}</p>
            <p>Telepon: ${escapeHTML(transaction.customer_phone || "-")}</p>

            <hr>

            <h3>Detail Barang</h3>

            <p>
                ${escapeHTML(transaction.merek || "")}
                ${escapeHTML(transaction.model || "")}
            </p>

            <p>ID Unit: ${escapeHTML(transaction.id_unit || "-")}</p>
            <p>IMEI 1: ${escapeHTML(transaction.imei_1 || "-")}</p>
            <p>IMEI 2: ${escapeHTML(transaction.imei_2 || "-")}</p>

            <table>
                <tr>
                    <td>Harga Jual</td>
                    <td class="right">
                        ${formatRupiah(transaction.harga_jual)}
                    </td>
                </tr>

                <tr>
                    <td>Diskon</td>
                    <td class="right">
                        ${formatRupiah(transaction.diskon)}
                    </td>
                </tr>

                <tr class="total">
                    <td>Total Pembayaran</td>
                    <td class="right">
                        ${formatRupiah(transaction.total_bayar)}
                    </td>
                </tr>
            </table>

            <h3>Informasi Pembayaran</h3>

            <p>Metode: ${escapeHTML(transaction.payment_method || "-")}</p>
            <p>Status: ${escapeHTML(transaction.payment_status || "-")}</p>

            <div class="footer">
                <p>Terima kasih telah berbelanja.</p>
                <strong>DIKY PHONE STORE</strong>
            </div>

            <button class="print-btn" onclick="window.print()">
                Cetak / Simpan PDF
            </button>

        </body>
        </html>
    `);

    invoiceWindow.document.close();
}
