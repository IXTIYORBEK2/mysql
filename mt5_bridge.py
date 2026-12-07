import MetaTrader5 as mt5
import json
import time
import urllib.request
from pathlib import Path

MT5_PATH = r"C:\Program Files\AMarkets - MetaTrader 5\terminal64.exe"

PROJECT_PATH = Path(r"D:\mysql-demo")

PRICE_API = "http://127.0.0.1:5000/internal/mt5-price"
CANDLES_API = "http://127.0.0.1:5000/internal/mt5-candles"

INSTRUMENTS = [
    "XAUUSD",
    "EURUSD",
    "GBPUSD",
    "USDJPY",
    "BTCUSD",
    "ETHUSD"
]

TIMEFRAMES = {
    "1m": mt5.TIMEFRAME_M1,
    "5m": mt5.TIMEFRAME_M5,
    "15m": mt5.TIMEFRAME_M15,
    "1h": mt5.TIMEFRAME_H1,
    "4h": mt5.TIMEFRAME_H4,
    "1d": mt5.TIMEFRAME_D1
}


def get_token():
    env_file = PROJECT_PATH / ".env"

    if not env_file.exists():
        raise FileNotFoundError(".env fayli topilmadi")

    for line in env_file.read_text(encoding="utf-8").splitlines():
        if line.strip().startswith("MT5_BRIDGE_TOKEN="):
            return line.split("=", 1)[1].strip().strip('"').strip("'")

    raise ValueError("MT5_BRIDGE_TOKEN topilmadi")


TOKEN = get_token()


def send_request(url, data):
    request = urllib.request.Request(
        url,
        data=json.dumps(data).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-mt5-token": TOKEN
        },
        method="POST"
    )

    with urllib.request.urlopen(request, timeout=10) as response:
        return json.loads(response.read().decode("utf-8"))


def connect_mt5():
    if not mt5.initialize(path=MT5_PATH):
        print("MT5 ULANISH XATOSI:", mt5.last_error())
        return False

    available = []

    print("\n--- MT5 INSTRUMENTLARI ---")

    for instrument in INSTRUMENTS:
        if mt5.symbol_select(instrument, True):
            info = mt5.symbol_info(instrument)

            if info is not None:
                available.append(instrument)
                print(instrument, "| TANLANDI")
            else:
                print(instrument, "| MA'LUMOT TOPILMADI")
        else:
            print(instrument, "| TOPILMADI:", mt5.last_error())

    if not available:
        print("HECH BIR INSTRUMENT MAVJUD EMAS")
        mt5.shutdown()
        return False

    global ACTIVE_INSTRUMENTS
    ACTIVE_INSTRUMENTS = available

    print("\nMT5 MUVAFFAQIYATLI ULANDI!")
    print("FAOL INSTRUMENTLAR:", ACTIVE_INSTRUMENTS)

    return True


def send_price(instrument, bid, ask):
    return send_request(
        PRICE_API,
        {
            "instrument": instrument,
            "bid": float(bid),
            "ask": float(ask)
        }
    )


def send_historical_candles():
    for instrument in ACTIVE_INSTRUMENTS:
        for name, timeframe in TIMEFRAMES.items():
            rates = mt5.copy_rates_from_pos(
                instrument,
                timeframe,
                0,
                300
            )

            if rates is None or len(rates) == 0:
                print(
                    instrument,
                    name,
                    "| SHAMLAR TOPILMADI:",
                    mt5.last_error()
                )
                continue

            candles = []

            for rate in rates:
                candles.append({
                    "time": int(rate["time"]),
                    "open": float(rate["open"]),
                    "high": float(rate["high"]),
                    "low": float(rate["low"]),
                    "close": float(rate["close"])
                })

            try:
                result = send_request(
                    CANDLES_API,
                    {
                        "instrument": instrument,
                        "timeframe": name,
                        "candles": candles
                    }
                )

                if result.get("success"):
                    print(
                        f"{instrument} {name} | "
                        f"{result['count']} TA SHAM | SERVERGA YUBORILDI"
                    )
                else:
                    print(
                        instrument,
                        name,
                        "| SERVER QABUL QILMADI:",
                        result
                    )

            except Exception as error:
                print(
                    instrument,
                    name,
                    "| SHAM YUBORISH XATOSI:",
                    error
                )


try:
    ACTIVE_INSTRUMENTS = []

    if not connect_mt5():
        raise RuntimeError("MT5 bilan ulanish amalga oshmadi")

    last_candle_sync = 0

    while True:
        if not mt5.terminal_info():
            print("MT5 ULANISHI UZILDI. QAYTA ULANISH...")

            mt5.shutdown()

            if not connect_mt5():
                time.sleep(5)
                continue

            last_candle_sync = 0

        for instrument in ACTIVE_INSTRUMENTS:
            tick = mt5.symbol_info_tick(instrument)

            if tick is None or tick.bid <= 0 or tick.ask < tick.bid:
                print(
                    instrument,
                    "| NARX OLISHDA XATOLIK:",
                    mt5.last_error()
                )
                continue

            try:
                result = send_price(
                    instrument,
                    tick.bid,
                    tick.ask
                )

                if result.get("success"):
                    print(
                        f"{instrument} | BID: {tick.bid} | "
                        f"ASK: {tick.ask} | LIVE"
                    )

            except Exception as error:
                print(instrument, "| NARX YUBORISH XATOSI:", error)

        now = time.monotonic()

        if now - last_candle_sync >= 30:
            print("\n--- BARCHA INSTRUMENTLAR SHAMLARI YANGILANMOQDA ---")

            send_historical_candles()

            last_candle_sync = now

        time.sleep(1)

except KeyboardInterrupt:
    print("\nMT5 BRIDGE TO'XTATILDI")

finally:
    mt5.shutdown()
