module.exports = async (req, res) => {
    try {
        if (req.method !== "GET") {
            return res.status(405).json({
                error: "Method not allowed"
            });
        }

        const token = process.env.TMDB_ACCESS_TOKEN;

        if (!token) {
            return res.status(500).json({
                error: "TMDB_ACCESS_TOKEN belum dipasang"
            });
        }

        const path = req.query.path;

        if (
            typeof path !== "string" ||
            !/^[a-zA-Z0-9/_-]+$/.test(path)
        ) {
            return res.status(400).json({
                error: "Invalid endpoint"
            });
        }

        const url = new URL(
            `https://api.themoviedb.org/3/${path}`
        );

        for (const [key, value] of Object.entries(req.query)) {
            if (key !== "path" && typeof value === "string") {
                url.searchParams.set(key, value);
            }
        }

        const response = await fetch(url, {
            headers: {
                Authorization: `Bearer ${token}`,
                Accept: "application/json"
            }
        });

        const data = await response.json();

        return res.status(response.status).json(data);

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            error: "Gagal menghubungi TMDB"
        });
    }
};
