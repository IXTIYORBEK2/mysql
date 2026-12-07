
let demoBalance = Number(localStorage.getItem("ix_demo_balance") || 10000);
let fundTransactions = JSON.parse(localStorage.getItem("ix_fund_transactions") || "[]");
let fundType = "deposit";
let selectedWithdrawMethod = "";

const CRYPTO_WALLET = "WALLET_ADDRESS_NOT_CONFIGURED";

function renderAccounts() {
    const balance = document.getElementById("accountBalance");
    const history = document.getElementById("fundHistory");

    if (balance) {
        balance.textContent = "$" + demoBalance.toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    if (history) {
        history.innerHTML = fundTransactions.length
            ? fundTransactions.map(t => `
                <div class="history-row">
                    <span>${t.type}</span>
                    <span style="color:${t.type === "DEPOSIT" ? "#16c784" : "#ea3943"}">
                        ${t.type === "DEPOSIT" ? "+" : "-"}$${Number(t.amount).toFixed(2)}
                    </span>
                    <span>${t.date}</span>
                    <span>${t.status || "Pending"}</span>
                </div>
            `).join("")
            : "<p>No transactions yet</p>";
    }
}

function openFundModal(type) {
    fundType = type;
    selectedWithdrawMethod = "";

    document.getElementById("fundTitle").textContent =
        type === "deposit" ? "Deposit Funds" : "Withdraw Funds";

    document.getElementById("depositMethods").hidden = type !== "deposit";
    document.getElementById("cardPayment").hidden = true;
    document.getElementById("cryptoPayment").hidden = true;
    document.getElementById("withdrawMethods").hidden = type !== "withdraw";

    document.getElementById("fundError").textContent = "";
    document.getElementById("fundModal").classList.add("show");
}

function closeFundModal() {
    document.getElementById("fundModal").classList.remove("show");
}

function selectPayment(method) {
    document.getElementById("depositMethods").hidden = true;
    document.getElementById("cardPayment").hidden = method !== "card";
    document.getElementById("cryptoPayment").hidden = method !== "crypto";
    document.getElementById("fundError").textContent = "";
}

function selectWithdraw(method) {
    selectedWithdrawMethod = method;

    document.getElementById("withdrawAddress").placeholder =
        method === "card"
            ? "Card details / provider reference"
            : "USDT TRC20 wallet address";
}

function startCardPayment() {
    const amount = Number(document.getElementById("cardAmount").value);
    const error = document.getElementById("fundError");

    if (!Number.isFinite(amount) || amount <= 0) {
        error.textContent = "Enter a valid amount.";
        return;
    }

    error.textContent =
        "Card payment provider is not connected. No payment has been made.";
}

function copyWallet() {
    const wallet = document.getElementById("cryptoWallet").textContent;

    if (!wallet || wallet === CRYPTO_WALLET) {
        document.getElementById("cryptoMessage").textContent =
            "USDT TRC20 wallet address is not configured.";
        return;
    }

    navigator.clipboard.writeText(wallet)
        .then(() => {
            document.getElementById("cryptoMessage").textContent = "Address copied.";
        })
        .catch(() => {
            document.getElementById("cryptoMessage").textContent = "Copy failed.";
        });
}

function submitWithdrawRequest() {
    const amount = Number(document.getElementById("withdrawAmount").value);
    const address = document.getElementById("withdrawAddress").value.trim();
    const error = document.getElementById("fundError");

    if (!selectedWithdrawMethod) {
        error.textContent = "Select a withdrawal method.";
        return;
    }

    if (!Number.isFinite(amount) || amount <= 0 || amount > demoBalance) {
        error.textContent = "Invalid amount or insufficient balance.";
        return;
    }

    if (!address) {
        error.textContent = "Enter destination details.";
        return;
    }

    error.textContent =
        "Withdrawal request is not connected to a payment backend. No money has been withdrawn.";
}

function submitFund() {
    const amount = Number(document.getElementById("fundAmount").value);
    const error = document.getElementById("fundError");

    if (!Number.isFinite(amount) || amount <= 0) {
        error.textContent = "Enter a valid amount.";
        return;
    }

    if (fundType === "withdraw" && amount > demoBalance) {
        error.textContent = "Insufficient balance.";
        return;
    }

    demoBalance += fundType === "deposit" ? amount : -amount;

    fundTransactions.unshift({
        type: fundType.toUpperCase(),
        amount,
        date: new Date().toLocaleString(),
        status: "Demo"
    });

    localStorage.setItem("ix_demo_balance", String(demoBalance));
    localStorage.setItem("ix_fund_transactions", JSON.stringify(fundTransactions));

    renderAccounts();
    closeFundModal();
}

renderAccounts();
