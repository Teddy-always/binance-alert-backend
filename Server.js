require('dotenv').config();
const ccxt = require('ccxt');
const express = require('express');
const cors = require('cors');

const app = express();
app.use(express.json());
app.use(cors());

// Binance Futures Connection
const binance = new ccxt.binance({
    apiKey: 'oLSFPwQO3fWMalDDA7At7Axo9ZEIW0qXtwBR6wGR4FUKIWo32P28KRfhniYZSlD2',
    secret: 'diJXktEB6b8ZvYvZbm8w7JM2uqwOY4rd51Zd7LciZxmyfxemrIPCnwL9GGgiGvIx',
    enableRateLimit: true,
    options: { 
        'defaultType': 'future',
        'recvWindow': 60000 // Binance එකට උපරිම කාලය (විනාඩියක්) දෙනවා
    }
});

// මෙන්න මේ function එකෙන් CCXT එකේ internal වෙලාව බලෙන්ම පස්සට කරනවා
binance.nonce = function () {
    // සාමාන්‍ය වෙලාවෙන් මිලිසෙකන්ඩ් 5000ක් (තත්පර 5ක්) අඩු කරලා request එක යවනවා
    return Date.now() + (this.options['timeDifference'] || 0) - 5000;
};

async function startServer() {
    try {
        console.log("Syncing time with Binance Server...");
        const serverTimeData = await binance.publicGetTime();
        const serverTime = serverTimeData['serverTime'];
        const localTime = Date.now();
        
        // පරතරය හරියටම ගණනය කරමු
        binance.options['timeDifference'] = serverTime - localTime;
        
        console.log(`Actual Offset: ${binance.options['timeDifference']}ms`);
        console.log("Nonce will be adjusted by -5000ms for safety.");

        app.listen(5000, () => {
            console.log('Backend running on port 5000');
        });
    } catch (err) {
        console.error("Failed to sync:", err.message);
    }
}

// Routes
app.get('/api/position', async (req, res) => {
    try {
        const positions = await binance.fetchPositions();
        const activeTrade = positions.find(p => Math.abs(parseFloat(p.contracts)) > 0);

        if (activeTrade) {
            let stopLossPrice = 0;
            try {
                const openOrders = await binance.fetchOpenOrders(activeTrade.symbol);
                const slOrder = openOrders.find(o => o.type.includes('STOP'));
                if (slOrder) stopLossPrice = slOrder.stopPrice;
            } catch (e) {
                console.log("SL fetch error:", e.message);
            }

            res.json({
                symbol: activeTrade.symbol,
                entryPrice: activeTrade.entryPrice,
                contracts: activeTrade.contracts,
                unrealizedPnl: activeTrade.unrealizedPnl,
                side: activeTrade.side,
                stopLossPrice: stopLossPrice
            });
        } else {
            res.json({ message: "No active trades" });
        }
    } catch (error) {
        console.error("Binance API Error:", error.message);
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/close-position', async (req, res) => {
    try {
        const { symbol, side, amount } = req.body;
        const closeSide = side.toLowerCase() === 'short' ? 'buy' : 'sell';
        const order = await binance.createOrder(symbol, 'market', closeSide, Math.abs(amount));
        res.json({ message: "Position Closed Successfully", order });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Server එක පණගන්වමු
startServer();