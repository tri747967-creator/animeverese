export default async function handler(req, res) {
  const API_TOKEN = process.env.TMDB_ACCESS_TOKEN;

  if (!API_TOKEN) {
    return res.status(500).json({
      error: "TMDB_ACCESS_TOKEN belum dikonfigurasi"
    });
  }

  const path = Array.isArray(req.query.path)
    ? req.query.path.join("/")
    : req.query.path || "";

  if (!/^[a-zA-Z0-9/_-]+$/.test(path)) {
    return res.status(400).json({
      error: "Invalid endpoint"
    });
  }

  try {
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
        Authorization: `Bearer ${API_TOKEN}`,
        Accept: "application/json"
      }
    });

    const data = await response.json();

    return res.status(response.status).json(data);
  } catch (error) {
    console.error("TMDB Error:", error);

    return res.status(500).json({
      error: "Gagal menghubungi TMDB"
    });
  }
}