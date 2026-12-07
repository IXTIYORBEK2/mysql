// IX CAPITAL — LIVE FLOATING P/L
let currentOpenTrades = [];

let currentMarketPrices = {
    XAUUSD: { bid: null, ask: null },
    EURUSD: { bid: null, ask: null },
    GBPUSD: { bid: null, ask: null },
    USDJPY: { bid: null, ask: null },
    BTCUSD: { bid: null, ask: null },
    ETHUSD: { bid: null, ask: null }
};

let currentXauBid = null;
let currentXauAsk = null;
let selectedInstrument = "XAUUSD";
let selectedTradeSide = null;
const API_BASE_URL = "https://influences-documentary-magnitude-jews.trycloudflare.com";
const API_URL = `${API_BASE_URL}/api/notes`;
const TOKEN_KEY = "ixcapital_token";

function apiUrl(path) {
    return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

const pages = document.querySelectorAll(".page");
const navLinks = document.querySelectorAll(".nav-link");
const pageTitle = document.getElementById("pageTitle");

const titles = {
    dashboard: "Dashboard",
    trade: "Trading Terminal",
    accounts: "Trading Accounts",
    history: "Trade History",
    notes: "Notes",
    security: "Security",
    database: "Database",
    settings: "Settings"
};

function getToken() {
    return sessionStorage.getItem(TOKEN_KEY);
}

function setStatus(message, isError = false) {
    const element = document.getElementById("authStatus");
    if (!element) return;

    element.textContent = message;
    element.style.color = isError ? "#ef6262" : "#20bd83";
}

function formatMoney(value) {
    return Number(value || 0).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

// Sahifalarni boshqarish
navLinks.forEach(link => {
    link.addEventListener("click", () => {
        const page = link.dataset.page;

        navLinks.forEach(item => item.classList.remove("active"));
        link.classList.add("active");

        pages.forEach(item => item.classList.remove("active"));

        const selectedPage = document.getElementById(page);

        if (selectedPage) {
            selectedPage.classList.add("active");
            pageTitle.textContent = titles[page] || "Dashboard";
        }

        if (page === "notes") loadNotes();
        if (page === "dashboard") {
            loadNotes();
            loadTradingData();
        }
        if (page === "accounts") loadAccounts();
        if (page === "history") {
            loadOpenTrades();
            loadTradeHistory();
        }
        if (page === "trade") loadPrice();
    });
});

// ======================================
// IX CAPITAL - MARKET INSTRUMENT SELECT
// ======================================

document.addEventListener("click", function(event) {
    const button = event.target.closest(".market-buy, .market-sell");

    if (!button) return;

    selectedInstrument = button.dataset.symbol;
    selectedTradeSide = button.dataset.side;

    // Trade sahifasini ochish
    pages.forEach(page => page.classList.remove("active"));

    const tradePage = document.getElementById("trade");

    if (tradePage) {
        tradePage.classList.add("active");
    }

    // Menyuni yangilash
    navLinks.forEach(link => {
        link.classList.toggle("active", link.dataset.page === "trade");
    });

    if (pageTitle) {
        pageTitle.textContent = "Trading Terminal";
    }

    // Instrument nomini yangilash
    const instrumentTitle = document.getElementById("selectedInstrument");

    if (instrumentTitle) {
        instrumentTitle.textContent = selectedInstrument;
    }

    // Instrument tavsifini yangilash
    const description = document.getElementById("instrumentDescription");

    const descriptions = {
        XAUUSD: "Gold / US Dollar",
        EURUSD: "Euro / US Dollar",
        GBPUSD: "British Pound / US Dollar",
        USDJPY: "US Dollar / Japanese Yen",
        BTCUSD: "Bitcoin / US Dollar",
        ETHUSD: "Ethereum / US Dollar"
    };

    if (description) {
        description.textContent =
            (descriptions[selectedInstrument] || selectedInstrument) +
            " · Demo instrument";
    }

// Tanlangan instrument narxini yangilash
loadPrice();

// Tanlangan instrument grafigini yangilash
if (typeof window.refreshSelectedInstrumentChart === "function") {
    window.refreshSelectedInstrumentChart();
}

    console.log(
        "Tanlangan instrument:",
        selectedInstrument,
        "Yo'nalish:",
        selectedTradeSide
    );
});

// Login
document.getElementById("loginForm").addEventListener("submit", async event => {
    event.preventDefault();

    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    const button = event.target.querySelector("button[type='submit']");

    button.disabled = true;
    setStatus("Tizimga kirilmoqda...");

    try {
    const response = await fetch(apiUrl("/api/auth/login"), {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ email, password })
        });

        const result = await response.json();

        if (!response.ok || !result.token) {
            throw new Error(result.message || "Login amalga oshmadi");
        }

        sessionStorage.setItem(TOKEN_KEY, result.token);

        document.getElementById("loginForm").reset();
        setStatus("Muvaffaqiyatli tizimga kirdingiz.");

        await loadTradingData();

    } catch (error) {
        setStatus(error.message, true);
    } finally {
        button.disabled = false;
    }
});

// Logout
document.getElementById("logoutButton").addEventListener("click", () => {
    sessionStorage.removeItem(TOKEN_KEY);

    document.getElementById("accountBalance").textContent = "$0.00";
    document.getElementById("accountEquity").textContent = "$0.00";
    document.getElementById("accountLeverage").textContent = "-";
    document.getElementById("accountsList").textContent =
        "Tizimga kirish talab qilinadi.";

    document.getElementById("loginPanel").style.display = "block";
    document.getElementById("logoutButton").style.display = "none";
    document.getElementById("userLabel").textContent = "Demo Trader";

    setStatus("Tizimdan chiqdingiz.");
});

// Login holatini ko'rsatish

function updateAuthUI() {
    const loggedIn = Boolean(getToken());

    const loginPanel = document.getElementById("loginPanel");
    const loginForm = document.getElementById("loginForm");
    const logoutButton = document.getElementById("logoutButton");
    const authStatus = document.getElementById("authStatus");

    if (loginPanel) loginPanel.style.display = "block";
    if (loginForm) loginForm.style.display = loggedIn ? "none" : "grid";
    if (logoutButton) logoutButton.style.display = loggedIn ? "inline-block" : "none";

    if (authStatus) {
        authStatus.textContent = loggedIn
            ? "Tizimga muvaffaqiyatli kirildi."
            : "Hisobingizga kirish uchun email va parolni kiriting.";
    }
}

// 
// Himoyalangan API so'rovi

async function authorizedFetch(url, options = {}) {
    const token = getToken();

    if (!token) {
        throw new Error("Avval tizimga kiring.");
    }

   const response = await fetch(apiUrl(url), {
        ...options,
        headers: {
            ...(options.headers || {}),
            Authorization: `Bearer ${token}`
        }
    });

    if (response.status === 401) {
        sessionStorage.removeItem(TOKEN_KEY);
        updateAuthUI();
        throw new Error("Sessiya tugadi. Qayta login qiling.");
    }

    if (!response.ok) {
        const errorResult = await response.json().catch(() => ({}));
        throw new Error(errorResult.message || "API xatoligi");
    }

    return response;
}

   

// Hisoblar va narxlarni yuklash
async function loadTradingData() {
    updateAuthUI();

    if (!getToken()) {
        document.getElementById("accountInfo").textContent =
            "Demo hisobni ko'rish uchun tizimga kiring.";
        return;
    }

    await Promise.all([
        loadAccounts(),
        loadPrice()
    ]);
}

// Hisoblar
async function loadAccounts() {
    const container = document.getElementById("accountsList");

    try {
        const response = await authorizedFetch("/api/accounts");
        const result = await response.json();
        const accounts = result.accounts || [];

        if (accounts.length === 0) {
            container.textContent = "Sizda hozircha hisob mavjud emas.";
            return;
        }

        const account = accounts[0];

        document.getElementById("accountBalance").textContent =
            "$" + formatMoney(account.balance);

        document.getElementById("accountEquity").textContent =
            "$" + formatMoney(account.balance);

        document.getElementById("accountLeverage").textContent =
            "1:" + account.leverage;

        document.getElementById("accountInfo").textContent =
            `${account.account_name} | ${account.account_type.toUpperCase()} | ` +
            `${account.account_number} | ${account.currency}`;

        container.replaceChildren();

        accounts.forEach(item => {
            const card = document.createElement("div");
            card.className = "stat-card";
            card.style.marginBottom = "12px";

            const name = document.createElement("h3");
            name.textContent = item.account_name;

            const number = document.createElement("p");
            number.textContent = "Account: " + item.account_number;

            const balance = document.createElement("h2");
            balance.textContent =
                item.currency + " " + formatMoney(item.balance);

            const type = document.createElement("p");
            type.textContent =
                item.account_type.toUpperCase() +
                " | Leverage 1:" + item.leverage;

            card.append(name, number, balance, type);
            container.appendChild(card);
        });

        document.getElementById("userLabel").textContent = "Demo Trader";

    } catch (error) {
        container.textContent = error.message;
        document.getElementById("accountInfo").textContent = error.message;
    }
}




// XAUUSD narxi

// IX CAPITAL: narx va tugma animatsiyalari
(function initIXAnimations() {
    if (document.getElementById("ix-animation-styles")) return;

    const style = document.createElement("style");
    style.id = "ix-animation-styles";

    style.textContent = `
        .ix-price-up {
            color: #22c55e !important;
            transition: color 0.2s ease;
        }

        .ix-price-down {
            color: #ef4444 !important;
            transition: color 0.2s ease;
        }

        .ix-price-normal {
            transition: color 0.5s ease;
        }

        .ix-button-pressed {
            filter: brightness(0.65) !important;
            transform: scale(0.97);
            transition: all 0.12s ease;
        }
            .market-buy.ix-market-up {
    background: #22c55e !important;
    color: #ffffff !important;
    box-shadow: 0 0 14px rgba(34, 197, 94, 0.7);
}

.market-sell.ix-market-down {
    background: #ef4444 !important;
    color: #ffffff !important;
    box-shadow: 0 0 14px rgba(239, 68, 68, 0.7);
}
    `;

    document.head.appendChild(style);

    document.addEventListener("click", function(event) {
        const button = event.target.closest(
            ".market-buy, .market-sell, #buyButton, #sellButton"
        );

        if (!button) return;

        button.classList.add("ix-button-pressed");

        setTimeout(() => {
            button.classList.remove("ix-button-pressed");
        }, 180);
    });
})();

function flashIXPrice(element, direction) {
    if (!element) return;

    element.classList.remove(
        "ix-price-up",
        "ix-price-down",
        "ix-price-normal"
    );

    if (direction === "up") {
        element.classList.add("ix-price-up");
    } else if (direction === "down") {
        element.classList.add("ix-price-down");
    }

    setTimeout(() => {
        element.classList.remove("ix-price-up", "ix-price-down");
        element.classList.add("ix-price-normal");
    }, 650);
}

function flashMarketButton(symbol, direction) {
    const button = document.querySelector(
        direction === "up"
            ? `.market-buy[data-symbol="${symbol}"]`
            : `.market-sell[data-symbol="${symbol}"]`
    );

    if (!button) return;

    const className = direction === "up"
        ? "ix-market-up"
        : "ix-market-down";

    button.classList.remove("ix-market-up", "ix-market-down");

    // Animatsiyani qayta ishga tushirish
    void button.offsetWidth;

    button.classList.add(className);

    setTimeout(() => {
        button.classList.remove(className);
    }, 600);
}

async function loadPrice() {
    try {
        const response = await authorizedFetch("/api/trading/prices");

        if (!response.ok) {
            throw new Error("Narxlarni olishda xatolik: " + response.status);
        }

        const result = await response.json();

        if (!result.success || !Array.isArray(result.prices)) {
            throw new Error("Server narxlar ro'yxatini qaytarmadi");
        }

        const priceDigits = {
            XAUUSD: 2,
            EURUSD: 5,
            GBPUSD: 5,
            USDJPY: 3,
            BTCUSD: 2,
            ETHUSD: 2
        };

   result.prices.forEach(price => {
    const symbol = price.instrument;

    // Eski narxni avval saqlab olamiz
    const previous = currentMarketPrices[symbol] || {};

    const newBid = Number(price.bid);
    const newAsk = Number(price.ask);

    const digits = priceDigits[symbol] ?? 2;

    const bidElement = document.getElementById(
        symbol === "XAUUSD" ? "bidPrice" : `bidPrice-${symbol}`
    );

    const askElement = document.getElementById(
        symbol === "XAUUSD" ? "askPrice" : `askPrice-${symbol}`
    );

    // BUY / SELL tugmalarini narx o'zgarishiga qarab yondirish
    if (Number.isFinite(previous.bid)) {
        if (newBid > previous.bid) {
            flashMarketButton(symbol, "up");
        } else if (newBid < previous.bid) {
            flashMarketButton(symbol, "down");
        }
    }

    // BID narxi
    if (bidElement) {
        if (Number.isFinite(previous.bid)) {
            flashIXPrice(
                bidElement,
                newBid > previous.bid ? "up" :
                newBid < previous.bid ? "down" : null
            );
        }

        bidElement.textContent = newBid.toFixed(digits);
    }

    // ASK narxi
    if (askElement) {
        if (Number.isFinite(previous.ask)) {
            flashIXPrice(
                askElement,
                newAsk > previous.ask ? "up" :
                newAsk < previous.ask ? "down" : null
            );
        }

        askElement.textContent = newAsk.toFixed(digits);
    }

    // Yangi narxlarni saqlash
    currentMarketPrices[symbol] = {
        bid: newBid,
        ask: newAsk,
        price_source: price.price_source,
        updated_at: price.updated_at
    };
});
        const selectedPrice = currentMarketPrices[selectedInstrument];

        if (!selectedPrice || !Number.isFinite(selectedPrice.bid)) {
            throw new Error(selectedInstrument + " narxi hali mavjud emas");
        }

        currentXauBid = selectedPrice.bid;
        currentXauAsk = selectedPrice.ask;

        const selectedDigits = priceDigits[selectedInstrument] ?? 2;

        document.getElementById("tradeBid").textContent =
            selectedPrice.bid.toFixed(selectedDigits);

        document.getElementById("tradeAsk").textContent =
            selectedPrice.ask.toFixed(selectedDigits);

        document.getElementById("priceUpdated").textContent =
            "Manba: " + String(selectedPrice.price_source || "MT5").toUpperCase() +
            " | Yangilangan: " +
            new Date(selectedPrice.updated_at).toLocaleString();

        renderOpenTradesPnl();

    } catch (error) {
        console.error("LIVE PRICES ERROR:", error);

        document.getElementById("tradeBid").textContent = "--";
        document.getElementById("tradeAsk").textContent = "--";
        document.getElementById("priceUpdated").textContent = error.message;
    }
}

// Notes uchun xavfsiz jadval katagi
function createCell(value) {
    const td = document.createElement("td");
    td.textContent = value ?? "";
    return td;
}

// Notes ro'yxati
async function loadNotes() {
    const table = document.getElementById("notesTable");

    try {
        const response = await fetch(API_URL);

        if (!response.ok) {
            throw new Error("Ma'lumotlarni olishda xatolik");
        }

        const result = await response.json();
        const notes = result.data || [];

        table.replaceChildren();

        document.getElementById("totalNotes").textContent = notes.length;
        document.getElementById("noteCount").textContent =
            notes.length + " ta";

        const today = new Date().toDateString();

        const todayCount = notes.filter(note => {
            if (!note.createdAt) return false;
            return new Date(note.createdAt).toDateString() === today;
        }).length;

        document.getElementById("todayNotes").textContent = todayCount;

        if (notes.length === 0) {
            const tr = document.createElement("tr");
            const td = createCell("Hozircha ma'lumot yo'q");
            td.colSpan = 4;
            tr.appendChild(td);
            table.appendChild(tr);
            return;
        }

        notes.forEach(note => {
            const tr = document.createElement("tr");

            tr.appendChild(createCell(note.id));
            tr.appendChild(createCell(note.name));
            tr.appendChild(createCell(note.description));

            const actions = document.createElement("td");

            const editButton = document.createElement("button");
            editButton.textContent = "Tahrirlash";
            editButton.className = "secondary";
            editButton.addEventListener("click", () => editNote(note));

            const deleteButton = document.createElement("button");
            deleteButton.textContent = "O'chirish";
            deleteButton.className = "danger";
            deleteButton.addEventListener("click", () => deleteNote(note.id));

            actions.append(editButton, deleteButton);
            tr.appendChild(actions);
            table.appendChild(tr);
        });

    } catch (error) {
        console.error(error);
        table.replaceChildren();

        const tr = document.createElement("tr");
        const td = createCell("Ma'lumotlarni yuklab bo'lmadi");
        td.colSpan = 4;
        tr.appendChild(td);
        table.appendChild(tr);
    }
}

// Yangi Notes qo'shish
document.getElementById("noteForm").addEventListener("submit", async event => {
    event.preventDefault();

    const name = document.getElementById("noteName").value.trim();
    const description =
        document.getElementById("noteDescription").value.trim();

    try {
        const response = await fetch(API_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ name, description })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Qo'shishda xatolik");
        }

        event.target.reset();
        await loadNotes();
        alert("Ma'lumot muvaffaqiyatli qo'shildi");

    } catch (error) {
        alert("Xatolik: " + error.message);
    }
});

// Notes tahrirlash
async function editNote(note) {
    const name = prompt("Yangi ism:", note.name);
    if (name === null) return;

    const description = prompt("Yangi tavsif:", note.description || "");
    if (description === null) return;

    try {
        const response = await fetch(`${API_URL}/${note.id}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                name: name.trim(),
                description: description.trim()
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Tahrirlashda xatolik");
        }

        await loadNotes();
        alert("Ma'lumot yangilandi");

    } catch (error) {
        alert(error.message);
    }
}

// Notes o'chirish
async function deleteNote(id) {
    if (!confirm("Ushbu ma'lumotni o'chirmoqchimisiz?")) return;

    try {
        const response = await fetch(`${API_URL}/${id}`, {
            method: "DELETE"
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "O'chirishda xatolik");
        }

        await loadNotes();
        alert("Ma'lumot o'chirildi");

    } catch (error) {
        alert(error.message);
    }
}

// Dastlabki ishga tushirish
updateAuthUI();
loadNotes();

if (getToken()) {
    loadTradingData();
}







// ======================================
// IX CAPITAL - XAUUSD DEMO CHART
// ======================================


// ======================================
// IX CAPITAL - XAUUSD REAL MT5 CHART
// ======================================

(function initTradingChart() {
    const chartElement = document.getElementById("tradingChart");

    if (!chartElement) return;

    if (!window.LightweightCharts) {
        chartElement.innerHTML =
            '<p style="color:#f0cc7b;padding:20px;">Grafik kutubxonasi yuklanmadi.</p>';
        return;
    }

    const chart = LightweightCharts.createChart(chartElement, {
        autoSize: true,
        height: 450,
        layout: {
            background: { color: "#090b0e" },
            textColor: "#c5c5c5"
        },
        grid: {
            vertLines: { color: "#1c2026" },
            horzLines: { color: "#1c2026" }
        },
        rightPriceScale: {
            borderColor: "#333333"
        },
        timeScale: {
            borderColor: "#333333",
            timeVisible: true,
            secondsVisible: false
        },
        crosshair: {
            mode: LightweightCharts.CrosshairMode.Normal
        }
    });

    const candleSeries = chart.addSeries(
        LightweightCharts.CandlestickSeries,
        {
            upColor: "#16a36a",
            downColor: "#e04f5f",
            borderUpColor: "#16a36a",
            borderDownColor: "#e04f5f",
            wickUpColor: "#16a36a",
            wickDownColor: "#e04f5f"
        }
    );

    const intervals = ["1m", "5m", "15m", "1h", "4h", "1d"];

    let activeTimeframe = "5m";
    let refreshTimer = null;

    async function loadRealCandles(timeframe) {
        try {
      const response = await fetch(
    apiUrl(`/market/candles/${timeframe}?instrument=${encodeURIComponent(selectedInstrument)}`),
    { cache: "no-store" }
);
            if (!response.ok) {
                throw new Error("Server javobi: " + response.status);
            }

            const result = await response.json();

            if (!result.candles || result.candles.length === 0) {
                throw new Error("MT5 sham ma'lumotlari hali mavjud emas");
            }

            candleSeries.setData(result.candles);
            chart.timeScale().fitContent();

            console.log(
                "MT5 REAL GRAFIK:",
                timeframe,
                result.candles.length,
                "sham"
            );

        } catch (error) {
            console.error("GRAFIK YUKLASH XATOSI:", error);
        }
    }

    function changeTimeframe(timeframe) {
        if (!intervals.includes(timeframe)) return;

        activeTimeframe = timeframe;

        document.querySelectorAll(".chart-time").forEach(button => {
            const selected = button.dataset.time === timeframe;

            button.style.background = selected ? "#d6a84f" : "#20242b";
            button.style.color = selected ? "#090b0e" : "#ffffff";
        });

        loadRealCandles(timeframe);
    }
    window.refreshSelectedInstrumentChart = function() {
    loadRealCandles(activeTimeframe);
};

    document.querySelectorAll(".chart-time").forEach(button => {
        button.addEventListener("click", () => {
            changeTimeframe(button.dataset.time);
        });
    });

    changeTimeframe("5m");

    refreshTimer = setInterval(() => {
        loadRealCandles(activeTimeframe);
    }, 15000);

    window.addEventListener("resize", () => {
        chart.applyOptions({
            width: chartElement.clientWidth
        });
    });

    console.log("IX CAPITAL REAL MT5 CHART LOADED");
})();




// ======================================
// IX CAPITAL - BUY / SELL DEMO ORDERS
// ======================================

(function initDemoOrders() {
    const buyButton = document.getElementById("buyButton");
    const sellButton = document.getElementById("sellButton");

    const lotInput = document.getElementById("orderLot");
    const slInput = document.getElementById("orderSL");
    const tpInput = document.getElementById("orderTP");
    const statusElement = document.getElementById("orderStatus");

    if (!buyButton || !sellButton) {
        console.warn("BUY/SELL buttons not found");
        return;
    }

    async function placeOrder(side) {
        if (!getToken()) {
            statusElement.textContent = "Avval tizimga kiring!";
            return;
        }

        const lot = Number(lotInput.value);

        if (!Number.isFinite(lot) || lot < 0.01 || lot > 10) {
            statusElement.textContent = "Lot 0.01 dan 10 gacha bo'lishi kerak.";
            return;
        }
const payload = {
    instrument: selectedInstrument || "XAUUSD",
    side,
    lot_size: lot,
    stop_loss: slInput.value || null,
    take_profit: tpInput.value || null
};

        buyButton.disabled = true;
        sellButton.disabled = true;
        statusElement.textContent = "Order yuborilmoqda...";

        try {
            const response = await authorizedFetch("/api/trading/order", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Order ochilmadi");
            }

            statusElement.textContent =
                `${side.toUpperCase()} order ochildi! ` +
                `ID: ${result.order.id} | ` +
                `Narx: ${result.order.entry_price} | ` +
                `Margin: $${result.order.margin}`;

         console.log("DEMO ORDER:", result.order);

// Ochiq pozitsiyalarni yangilash
await loadOpenTrades();

if (typeof loadTradingData === "function") {
    await loadTradingData();
}

        } catch (error) {
            statusElement.textContent = error.message;
            console.error("ORDER ERROR:", error);

        } finally {
            buyButton.disabled = false;
            sellButton.disabled = false;
        }
    }

    buyButton.addEventListener("click", () => {
        placeOrder("buy");
    });

    sellButton.addEventListener("click", () => {
        placeOrder("sell");
    });

    console.log("IX CAPITAL BUY/SELL SYSTEM LOADED");
})();


// IX CAPITAL — OPEN POSITIONS
// IX CAPITAL — OPEN POSITIONS
async function loadOpenTrades() {
    try {
        const response = await authorizedFetch("/api/trading/open");
        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Pozitsiyalar yuklanmadi");
        }

        currentOpenTrades = result.trades || [];
        renderOpenTradesPnl();

    } catch (error) {
        console.error("OPEN TRADES:", error);

        const tableBody = document.getElementById("historyOpenTradesBody");

        if (tableBody) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="10" style="color:#e04f5f;text-align:center;">
                        ${error.message}
                    </td>
                </tr>
            `;
        }
    }
}


// IX CAPITAL — LIVE PROFIT / LOSS


// IX CAPITAL — MOBILE OPEN TRADE CARDS
function renderOpenTradesPnl() {
    const container = document.getElementById("historyOpenTradesBody");

    if (!container) return;

    if (currentOpenTrades.length === 0) {
        container.innerHTML = `
            <div class="trade-empty" style="text-align:center;padding:20px;color:#999;">
                Hozircha ochiq pozitsiyalar yo‘q
            </div>
        `;
        return;
    }

    const contractSizes = {
        XAUUSD: 100,
        EURUSD: 100000,
        GBPUSD: 100000,
        USDJPY: 100000,
        BTCUSD: 1,
        ETHUSD: 10
    };

    const priceDigits = {
        XAUUSD: 2,
        EURUSD: 5,
        GBPUSD: 5,
        USDJPY: 3,
        BTCUSD: 2,
        ETHUSD: 2
    };

    container.innerHTML = currentOpenTrades.map(trade => {
        const symbol = trade.instrument;
        const isBuy = trade.side === "buy";

        const marketPrice = currentMarketPrices[symbol];

        const currentPrice = marketPrice
            ? Number(isBuy ? marketPrice.bid : marketPrice.ask)
            : NaN;

        const entry = Number(trade.entry_price);
        const lot = Number(trade.lot_size);
        const contractSize = contractSizes[symbol] || 0;
        const digits = priceDigits[symbol] ?? 2;

        let profitText = "--";
        let profitColor = "#999";
        let currentPriceText = "--";

        if (
            Number.isFinite(currentPrice) &&
            Number.isFinite(entry) &&
            Number.isFinite(lot) &&
            contractSize > 0
        ) {
            let profit = (
                (isBuy ? currentPrice - entry : entry - currentPrice)
                * lot
                * contractSize
            );

            // USDJPY foydasi JPY dan USD ga taxminiy o'tkaziladi
            if (symbol === "USDJPY") {
                const conversionRate = isBuy
                    ? Number(marketPrice.ask)
                    : Number(marketPrice.bid);

                if (conversionRate > 0) {
                    profit = profit / conversionRate;
                }
            }

            profitText =
                `${profit >= 0 ? "+" : "-"}$${Math.abs(profit).toFixed(2)}`;

            profitColor = profit >= 0 ? "#16c784" : "#ea3943";
            currentPriceText = currentPrice.toFixed(digits);
        }

        return `
            <div class="open-trade-card">

                <div class="open-trade-top">
                    <span class="open-trade-symbol">
                        ${symbol}
                    </span>

                    <span class="open-trade-side"
                          style="color:${isBuy ? "#16c784" : "#ea3943"}">
                        ${trade.side.toUpperCase()}
                    </span>
                </div>

                <div class="open-trade-details">

                    <div>
                        <small>Kirish narxi</small>
                        <strong>${Number(trade.entry_price).toFixed(digits)}</strong>
                    </div>

                    <div>
                        <small>Joriy narx</small>
                        <strong>${currentPriceText}</strong>
                    </div>

                    <div>
                        <small>Lot</small>
                        <strong>${lot.toFixed(2)}</strong>
                    </div>

                </div>

                <div class="open-trade-profit"
                     style="color:${profitColor}">
                    ${profitText}
                </div>

                <button
                    type="button"
                    class="open-trade-close"
                    onclick="closeTrade(${Number(trade.id)})">
                    CLOSE POSITION
                </button>

            </div>
        `;
    }).join("");
}



// ======================================
// IX CAPITAL - CLOSED TRADE HISTORY
// ======================================
async function loadTradeHistory() {
    const body = document.getElementById("historyClosedTradesBody");

    if (!body) return;

    try {
        const response = await authorizedFetch("/api/trading/history");
        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Tarix yuklanmadi");
        }

        const trades = result.trades || [];

        const count = document.getElementById("historyClosedCount");
        const openCount = document.getElementById("historyOpenCount");
        const netProfit = document.getElementById("historyNetProfit");

        if (count) count.textContent = trades.length;
        if (openCount) openCount.textContent = currentOpenTrades.length;

        const total = trades.reduce(
            (sum, trade) => sum + Number(trade.profit_loss || 0),
            0
        );

        if (netProfit) {
            netProfit.textContent =
                `${total >= 0 ? "+" : "-"}$${Math.abs(total).toFixed(2)}`;
            netProfit.style.color = total >= 0 ? "#16c784" : "#ea3943";
        }

        if (!trades.length) {
            body.innerHTML = `
                <tr>
                    <td colspan="8" style="text-align:center;padding:22px;color:#999;">
                        Hozircha yopilgan savdolar yo‘q
                    </td>
                </tr>
            `;
            return;
        }

        body.innerHTML = trades.map(trade => {
            const profit = Number(trade.profit_loss || 0);
            const color = profit >= 0 ? "#16c784" : "#ea3943";

            const opened = trade.created_at
                ? new Date(trade.created_at).toLocaleString("uz-UZ")
                : "-";

            const closed = trade.closed_at
                ? new Date(trade.closed_at).toLocaleString("uz-UZ")
                : "-";

            return `
                <tr>
                    <td>${trade.instrument || "-"}</td>
                    <td style="color:${trade.side === "buy" ? "#16c784" : "#ea3943"}">
                        ${(trade.side || "-").toUpperCase()}
                    </td>
                    <td>${Number(trade.lot_size || 0).toFixed(2)}</td>
                    <td>${Number(trade.entry_price || 0).toFixed(5)}</td>
                    <td>${Number(trade.exit_price || 0).toFixed(5)}</td>
                    <td style="color:${color};font-weight:700">
                        ${profit >= 0 ? "+" : "-"}$${Math.abs(profit).toFixed(2)}
                    </td>
                    <td>${opened}</td>
                    <td>${closed}</td>
                </tr>
            `;
        }).join("");

    } catch (error) {
        console.error("TRADE HISTORY ERROR:", error);

        body.innerHTML = `
            <tr>
                <td colspan="8" style="text-align:center;color:#ea3943;padding:20px;">
                    ${error.message}
                </td>
            </tr>
        `;
    }
}
// IX CAPITAL — CLOSE POSITION

// ======================================
// IX CAPITAL - CLOSED TRADE HISTORY
// ======================================
async function loadTradeHistory() {
    const body = document.getElementById("historyClosedTradesBody");

    if (!body) return;

    try {
        const response = await authorizedFetch("/api/trading/history");
        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Tarix yuklanmadi");
        }

        const trades = result.trades || [];

        const count = document.getElementById("historyClosedCount");
        const openCount = document.getElementById("historyOpenCount");
        const netProfit = document.getElementById("historyNetProfit");

        if (count) count.textContent = trades.length;
        if (openCount) openCount.textContent = currentOpenTrades.length;

        const total = trades.reduce(
            (sum, trade) => sum + Number(trade.profit_loss || 0),
            0
        );

        if (netProfit) {
            netProfit.textContent =
                `${total >= 0 ? "+" : "-"}$${Math.abs(total).toFixed(2)}`;
            netProfit.style.color = total >= 0 ? "#16c784" : "#ea3943";
        }

        if (!trades.length) {
            body.innerHTML = `
                <tr>
                    <td colspan="8" style="text-align:center;padding:22px;color:#999;">
                        Hozircha yopilgan savdolar yo‘q
                    </td>
                </tr>
            `;
            return;
        }

        body.innerHTML = trades.map(trade => {
            const profit = Number(trade.profit_loss || 0);
            const color = profit >= 0 ? "#16c784" : "#ea3943";

            const opened = trade.created_at
                ? new Date(trade.created_at).toLocaleString("uz-UZ")
                : "-";

            const closed = trade.closed_at
                ? new Date(trade.closed_at).toLocaleString("uz-UZ")
                : "-";

            return `
                <tr>
                    <td>${trade.instrument || "-"}</td>
                    <td style="color:${trade.side === "buy" ? "#16c784" : "#ea3943"}">
                        ${(trade.side || "-").toUpperCase()}
                    </td>
                    <td>${Number(trade.lot_size || 0).toFixed(2)}</td>
                    <td>${Number(trade.entry_price || 0).toFixed(5)}</td>
                    <td>${Number(trade.exit_price || 0).toFixed(5)}</td>
                    <td style="color:${color};font-weight:700">
                        ${profit >= 0 ? "+" : "-"}$${Math.abs(profit).toFixed(2)}
                    </td>
                    <td>${opened}</td>
                    <td>${closed}</td>
                </tr>
            `;
        }).join("");

    } catch (error) {
        console.error("TRADE HISTORY ERROR:", error);

        body.innerHTML = `
            <tr>
                <td colspan="8" style="text-align:center;color:#ea3943;padding:20px;">
                    ${error.message}
                </td>
            </tr>
        `;
    }
}
// IX CAPITAL — CLOSE POSITION
async function closeTrade(id) {

    const panel = document.getElementById("closeResultPanel");

    try {
        const response = await authorizedFetch(
            `/api/trading/close/${id}`,
            { method: "POST" }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Pozitsiya yopilmadi");
        }

        const profit = Number(result.trade.profit_loss);
        const isProfit = profit >= 0;

        document.getElementById("closeResultStatus").textContent =
            isProfit ? "PROFIT" : "LOSS";

        document.getElementById("closeResultStatus").style.color =
            isProfit ? "#16c784" : "#e04f5f";

        document.getElementById("closeResultProfit").textContent =
            `${isProfit ? "+" : ""}$${profit.toFixed(2)}`;

        document.getElementById("closeResultProfit").style.color =
            isProfit ? "#16c784" : "#e04f5f";

        document.getElementById("closeResultId").textContent =
            `#${result.trade.id}`;

        document.getElementById("closeResultPrice").textContent =
            Number(result.trade.exit_price).toFixed(2);

        document.getElementById("closeResultMessage").textContent =
            isProfit
                ? "Savdo foyda bilan yopildi."
                : "Savdo zarar bilan yopildi.";

        panel.style.display = "block";

        await loadOpenTrades();

        if (typeof loadTradingData === "function") {
            await loadTradingData();
        }

        panel.scrollIntoView({ behavior: "smooth", block: "center" });

    } catch (error) {
        console.error("CLOSE ERROR:", error);
        document.getElementById("closeResultMessage").textContent =
            error.message;
        panel.style.display = "block";
    }
}


// IX CAPITAL — LIVE TRADING REFRESH

let liveTradingRefreshStarted = false;

function startLiveTradingRefresh() {
    if (liveTradingRefreshStarted) return;

    liveTradingRefreshStarted = true;

    setInterval(async () => {
        try {
            await Promise.all([
                loadPrice(),
                loadOpenTrades()
            ]);
        } catch (error) {
            console.error("LIVE REFRESH ERROR:", error);
        }
    }, 1000);
}

// Sahifa yuklanganda avtomatik boshlash
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startLiveTradingRefresh);
} else {
    startLiveTradingRefresh();
}

