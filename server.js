const express = require('express');
const axios = require('axios');
const cors = require('cors');

const app = express();
app.use(express.json());
app.use(cors());
app.use(express.static('public'));

// DATABASE PENGGUNA
const usersDB = {
    "admin_ch7": { password: "ch7333", domain: "ch7news-update.blogspot.com", domainId: 1896921 },
    "admin_hese": { password: "hese222", domain: "heseasupan.blogspot.com", domainId: 2871927 },
    "admin_mgr": { password: "mgr123", domain: "mgronlinelive.blogspot.com", domainId: 1885291 },
    "admin_sprite": { password: "sprite444", domain: "spritebababi.blogspot.com", domainId: 1909856 }
};

// TOKEN API ADSTERRA
const ADSTERRA_API_KEY = "70fbdff30525470ba9112c82c234bd7f";
const BASE_URL = "https://api3.adsterratools.com/publisher";

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    const user = usersDB[username];

    if (user && user.password === password) {
        res.json({ success: true, domain: user.domain, token: username });
    } else {
        res.status(401).json({ success: false, message: "Username atau password salah" });
    }
});

app.get('/api/stats', async (req, res) => {
    const userToken = req.headers['authorization'];
    const user = usersDB[userToken];

    if (!user) {
        return res.status(403).json({ error: "Akses ditolak" });
    }

    const today = new Date().toISOString().split('T')[0];
    const startDate = req.query.start_date || today;
    const finishDate = req.query.finish_date || today;
    const country = req.query.country || ""; // "" (Semua), "BREAKDOWN" (Per Negara), atau kode ISO ("ID", "US", dll)

    try {
        const headers = {
            'X-API-Key': ADSTERRA_API_KEY,
            'Accept': 'application/json'
        };

        let targetDomainId = user.domainId;

        // Jika domainId tidak di-hardcode di usersDB, cari otomatis
        if (!targetDomainId) {
            const domainsRes = await axios.get(`${BASE_URL}/domains.json`, { headers });
            const domainList = domainsRes.data.items || domainsRes.data || [];

            const targetDomainObj = domainList.find(d => {
                const dName = d.domain || d.name || d.domain_name || "";
                return dName.toLowerCase().includes(user.domain.toLowerCase());
            });

            if (!targetDomainObj) {
                return res.json([{
                    domain: user.domain,
                    country: country || 'Semua',
                    impressions: 0,
                    clicks: 0,
                    ctr: "0%",
                    cpm: 0,
                    revenue: 0
                }]);
            }
            targetDomainId = targetDomainObj.id;
        }

        // Susun parameter request ke Adsterra
        const params = {
            start_date: startDate,
            finish_date: finishDate,
            domain: targetDomainId,
            group_by: country === 'BREAKDOWN' ? 'country' : 'domain'
        };

        if (country && country !== 'BREAKDOWN') {
            params.country = country;
        }

        const statsRes = await axios.get(`${BASE_URL}/stats.json`, { headers, params });
        const rawItems = statsRes.data.items || statsRes.data || [];

        let filteredStats = [];

        if (country === 'BREAKDOWN') {
            // Rincian per negara, diurutkan dari revenue tertinggi
            filteredStats = rawItems
                .map(item => ({
                    domain: user.domain,
                    country: item.country || '-',
                    impressions: item.impression || item.impressions || 0,
                    clicks: item.clicks || 0,
                    ctr: item.ctr || 0,
                    cpm: item.cpm || 0,
                    revenue: item.revenue || 0
                }))
                .sort((a, b) => b.revenue - a.revenue);
        } else {
            // Total semua negara atau 1 negara spesifik
            filteredStats = rawItems
                .filter(item => String(item.domain) === String(targetDomainId))
                .map(item => ({
                    domain: user.domain,
                    country: country || 'Semua',
                    impressions: item.impression || item.impressions || 0,
                    clicks: item.clicks || 0,
                    ctr: item.ctr || 0,
                    cpm: item.cpm || 0,
                    revenue: item.revenue || 0
                }));
        }

        // Jika tidak ada data, tampilkan 0
        if (filteredStats.length === 0) {
            filteredStats = [{
                domain: user.domain,
                country: country === 'BREAKDOWN' ? '-' : (country || 'Semua'),
                impressions: 0,
                clicks: 0,
                ctr: "0%",
                cpm: 0,
                revenue: 0
            }];
        }

        res.json(filteredStats);

    } catch (error) {
        if (error.response) {
            return res.status(error.response.status).json({
                error: `Adsterra Error: ${JSON.stringify(error.response.data)}`
            });
        }
        res.status(500).json({ error: error.message });
    }
});

module.exports = app;
