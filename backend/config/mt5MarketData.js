const instruments = [
    "XAUUSD",
    "EURUSD",
    "GBPUSD",
    "USDJPY",
    "BTCUSD",
    "ETHUSD"
];

const timeframes = [
    "1m",
    "5m",
    "15m",
    "1h",
    "4h",
    "1d"
];

const candles = {};

for (const instrument of instruments) {
    candles[instrument] = {};

    for (const timeframe of timeframes) {
        candles[instrument][timeframe] = [];
    }
}

const marketData = {
    instruments,
    timeframes,
    candles,
    updatedAt: {}
};

module.exports = marketData;
