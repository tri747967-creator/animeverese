
/* ==================================================
   ANIMEVERSE — COMPLETE JAVASCRIPT
   One Universe, Infinite Stories.
================================================== */


/* ================= CONFIGURATION ================= */

const API = "https://api.tenrai.org/v1";

// TMDB melalui backend lokal
const TMDB_API = "/api/tmdb";

const WATCH_REGION = "JP";
const ITEMS_PER_PAGE = 20;


/* ================= DOM ================= */

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

const catalog = $("#catalog");
const searchInput = $("#searchInput");
const searchBtn = $("#searchBtn");
const loadMoreBtn = $("#loadMore");

const modal = $("#detailModal");
const modalContent = $("#modalContent");
const modalClose = $("#modalClose");
const modalBackdrop = $("#modalBackdrop");


/* ================= STATE ================= */

let currentPage = "home";
let currentType = "anime";
let currentQuery = "";
let currentFilter = "all";
let currentPageNumber = 1;

let currentItems = [];
let isLoading = false;
let hasNextPage = false;

let searchTimer = null;
let activeLoadId = 0;
let activeDetailId = 0;

let favorites = [];

try {
    favorites = JSON.parse(
        localStorage.getItem("animeverse_favorites") || "[]"
    );

    if (!Array.isArray(favorites)) favorites = [];
} catch {
    favorites = [];
}

const apiCache = new Map();
const tmdbCache = new Map();
const watchCache = new Map();


/* ================= PAGE CONFIG ================= */

const config = {
    anime: {
        title: "Trending Anime",
        description: "Explore anime from Japan and around the world.",
        endpoint: "/top/anime"
    },

    characters: {
        title: "Popular Characters",
        description: "Discover characters from countless anime universes.",
        endpoint: "/top/characters"
    },

    manga: {
        title: "Popular Manga",
        description: "Explore manga loved by readers.",
        endpoint: "/top/manga"
    }
};


/* ================= UTILITIES ================= */

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function safeURL(value = "") {
    try {
        const url = new URL(value);

        if (url.protocol === "https:") {
            return url.href;
        }
    } catch {}

    return "";
}

function imageOf(item) {
    return (
        item?.images?.webp?.large_image_url ||
        item?.images?.jpg?.large_image_url ||
        item?.images?.webp?.image_url ||
        item?.images?.jpg?.image_url ||
        ""
    );
}

function getTitle(item, type) {
    if (type === "characters") {
        return item.name || "Unknown Character";
    }

    return item.title_english || item.title || "Unknown Title";
}

function getScore(item, type) {
    if (type === "characters") {
        return item.favorites
            ? `♥ ${Number(item.favorites).toLocaleString()}`
            : "Character";
    }

    return item.score ? `★ ${item.score}` : "Unrated";
}

function favoriteKey(item, type) {
    return `${type}-${item.mal_id}`;
}

function isFavorite(item, type) {
    return favorites.some(
        fav => fav.key === favoriteKey(item, type)
    );
}

function formatNumber(value) {
    return Number(value || 0).toLocaleString("en-US");
}

function normalizeTitle(value = "") {
    return String(value)
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^\p{L}\p{N}]/gu, "");
}

function findItemById(id, type) {
    const item = currentItems.find(entry =>
        Number(entry.mal_id) === Number(id) &&
        (
            entry.__type === type ||
            (!entry.__type && currentType === type)
        )
    );

    if (item) return item;

    const saved = favorites.find(entry =>
        Number(entry.item?.mal_id) === Number(id) &&
        entry.type === type
    );

    return saved?.item || null;
}


/* ================= API REQUEST ================= */

async function apiRequest(endpoint) {
    const url = API + endpoint;

    if (apiCache.has(url)) {
        return apiCache.get(url);
    }

    const response = await fetch(url);

    if (!response.ok) {
        if (response.status === 429) {
            throw new Error("API rate limit reached. Please wait.");
        }

        if (response.status === 404) {
            throw new Error("Requested data was not found.");
        }

        throw new Error(`API error: ${response.status}`);
    }

    const result = await response.json();

    apiCache.set(url, result);

    return result;
}


/* ================= TMDB REQUEST ================= */

// Tidak ada token di frontend.
// Backend membaca token dari file .env.

async function tmdbRequest(endpoint) {
    const url = TMDB_API + endpoint;

    if (tmdbCache.has(url)) {
        return tmdbCache.get(url);
    }

    const response = await fetch(url, {
        method: "GET",
        headers: {
            Accept: "application/json"
        }
    });

    if (!response.ok) {
        let message = `TMDB API error: ${response.status}`;

        try {
            const errorData = await response.json();

            if (errorData.status_message) {
                message = errorData.status_message;
            }
        } catch {}

        throw new Error(message);
    }

    const result = await response.json();

    tmdbCache.set(url, result);

    return result;
}


/* ================= NAVIGATION ================= */

function setActiveNav(page) {
    $$(".nav-btn").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.page === page
        );
    });
}

function updateHeading(title, description, eyebrow) {
    $("#sectionTitle").textContent = title;
    $("#sectionDescription").textContent = description;
    $("#sectionEyebrow").textContent = eyebrow;
    $("#breadcrumb").textContent = `Discover / ${title}`;
}

async function navigate(page) {
    if (
        !["home", "anime", "characters", "manga", "favorites"].includes(page)
    ) return;

    activeLoadId++;
    isLoading = false;

    currentPage = page;
    currentQuery = "";
    currentPageNumber = 1;
    currentFilter = "all";

    searchInput.value = "";
    clearTimeout(searchTimer);

    setActiveNav(page);

    $("#hero").style.display = page === "home" ? "block" : "none";
    $("#filterBar").style.display = page === "anime" ? "flex" : "none";
    $("#sortSelect").value = "default";

    $$(".filter-chip").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.filter === "all"
        );
    });

    if (page === "favorites") {
        currentType = "favorites";

        updateHeading(
            "My Favorites",
            "Your personal anime collection.",
            "YOUR LIBRARY"
        );

        renderFavorites();
        return;
    }

    currentType = page === "home" ? "anime" : page;

    const data = config[currentType];

    updateHeading(
        page === "home" ? data.title : page.toUpperCase(),
        data.description,
        page === "home"
            ? "DISCOVER SOMETHING NEW"
            : "EXPLORE COLLECTION"
    );

    await loadData(true);
}


/* ================= LOAD DATA ================= */

async function loadData(reset = false) {
    if (isLoading && !reset) return;

    if (reset) {
        currentPageNumber = 1;
        currentItems = [];
    }

    const requestId = ++activeLoadId;

    isLoading = true;

    loadMoreBtn.disabled = true;
    loadMoreBtn.textContent = "Loading...";

    if (reset) {
        catalog.innerHTML = `
            <div class="loading">✦ Loading universe...</div>
        `;
    }

    try {
        let endpoint;

        if (currentQuery) {
            endpoint =
                `/${currentType}` +
                `?q=${encodeURIComponent(currentQuery)}` +
                `&page=${currentPageNumber}` +
                `&limit=${ITEMS_PER_PAGE}`;

        } else if (
            currentFilter !== "all" &&
            currentType === "anime"
        ) {
            endpoint =
                `/top/anime?filter=${encodeURIComponent(currentFilter)}` +
                `&page=${currentPageNumber}&limit=${ITEMS_PER_PAGE}`;

        } else {
            endpoint =
                `${config[currentType].endpoint}` +
                `?page=${currentPageNumber}&limit=${ITEMS_PER_PAGE}`;
        }

        const result = await apiRequest(endpoint);

        if (requestId !== activeLoadId) return;

        const items = Array.isArray(result.data)
            ? result.data
            : [];

        hasNextPage = Boolean(
            result.pagination?.has_next_page
        );

        currentItems = reset
            ? items
            : [...currentItems, ...items];

        renderCatalog();

        $("#resultCount").textContent =
            `${currentItems.length} results loaded`;

        $("#pageInfo").textContent =
            `Page ${currentPageNumber}`;

        loadMoreBtn.style.display = hasNextPage
            ? "inline-block"
            : "none";

    } catch (error) {
        if (requestId !== activeLoadId) return;

        catalog.innerHTML = `
            <div class="empty">
                <h3>Oops! Something went wrong.</h3>
                <p>${escapeHTML(error.message)}</p>

                <button class="load-more" id="retryLoadBtn">
                    Try Again
                </button>
            </div>
        `;

        $("#retryLoadBtn")?.addEventListener("click", () => {
            loadData(true);
        });

        loadMoreBtn.style.display = "none";

    } finally {
        if (requestId === activeLoadId) {
            isLoading = false;
            loadMoreBtn.disabled = false;
            loadMoreBtn.textContent = "Load More ↓";
        }
    }
}


/* ================= CARD RENDERER ================= */

function createCard(item, type) {
    const title = escapeHTML(getTitle(item, type));
    const image = escapeHTML(safeURL(imageOf(item)));
    const score = escapeHTML(getScore(item, type));

    const id = Number(item.mal_id);
    const saved = isFavorite(item, type);

    const subtitle = type === "characters"
        ? "Anime Character"
        : escapeHTML(item.type || type);

    return `
        <article
            class="card"
            data-id="${id}"
            data-type="${type}"
        >
            <button
                class="favorite-btn ${saved ? "saved" : ""}"
                data-fav-id="${id}"
                data-fav-type="${type}"
                aria-label="Toggle favorite"
            >
                ${saved ? "♥" : "♡"}
            </button>

            <div class="card-image">
                <img
                    src="${image}"
                    alt="${title}"
                    loading="lazy"
                    onerror="this.style.opacity='.15'"
                >

                <span class="card-score">${score}</span>
            </div>

            <div class="card-body">
                <div class="card-title" title="${title}">
                    ${title}
                </div>

                <div class="card-meta">
                    ${subtitle}
                </div>

                <span class="card-type">
                    ${type.toUpperCase()}
                </span>
            </div>
        </article>
    `;
}

function renderCatalog() {
    const sort = $("#sortSelect").value;
    let items = [...currentItems];

    if (sort === "score") {
        items.sort(
            (a, b) => (b.score || 0) - (a.score || 0)
        );
    }

    if (sort === "favorites") {
        items.sort(
            (a, b) => (b.favorites || 0) - (a.favorites || 0)
        );
    }

    if (!items.length) {
        catalog.innerHTML = `
            <div class="empty">
                <h3>No results found.</h3>
                <p>Try another keyword.</p>
            </div>
        `;
        return;
    }

    catalog.innerHTML = items.map(item =>
        createCard(item, item.__type || currentType)
    ).join("");
}


/* ================= SEARCH ================= */

function updateSearchHeading(query) {
    $("#hero").style.display = "block";

    updateHeading(
        `Search: ${query}`,
        `Search results for "${query}"`,
        "SEARCH RESULTS"
    );
}

async function searchData() {
    const query = searchInput.value.trim();

    if (!query) return;

    const requestId = ++activeLoadId;

    currentQuery = query;
    currentPageNumber = 1;
    isLoading = true;

    updateSearchHeading(query);

    loadMoreBtn.style.display = "none";

    catalog.innerHTML = `
        <div class="loading">
            ✦ Searching anime, manga, and characters...
        </div>
    `;

    try {
        const types = ["anime", "manga", "characters"];
        const encoded = encodeURIComponent(query);

        const responses = await Promise.allSettled(
            types.map(type =>
                apiRequest(
                    `/${type}?q=${encoded}&page=1&limit=10`
                )
            )
        );

        if (requestId !== activeLoadId) return;

        const merged = [];

        responses.forEach((response, index) => {
            if (response.status !== "fulfilled") return;

            const items = Array.isArray(response.value?.data)
                ? response.value.data
                : [];

            items.forEach(item => {
                merged.push({
                    ...item,
                    __type: types[index]
                });
            });
        });

        currentItems = merged;

        if (!merged.length) {
            catalog.innerHTML = `
                <div class="empty">
                    <h3>No results found.</h3>
                    <p>Try another keyword.</p>
                </div>
            `;
        } else {
            catalog.innerHTML = merged.map(item =>
                createCard(item, item.__type)
            ).join("");
        }

        $("#resultCount").textContent =
            `${merged.length} results found`;

        $("#pageInfo").textContent = "All Categories";

    } catch (error) {
        if (requestId !== activeLoadId) return;

        catalog.innerHTML = `
            <div class="empty">
                <h3>Search failed.</h3>
                <p>${escapeHTML(error.message)}</p>
            </div>
        `;

    } finally {
        if (requestId === activeLoadId) {
            isLoading = false;
        }
    }
}

searchBtn.addEventListener("click", () => {
    clearTimeout(searchTimer);
    searchData();
});

searchInput.addEventListener("keydown", event => {
    if (event.key === "Enter") {
        event.preventDefault();
        clearTimeout(searchTimer);
        searchData();
    }
});

searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);

    if (searchInput.value.trim().length >= 2) {
        searchTimer = setTimeout(searchData, 600);
    }
});


/* ================= FILTER ================= */

$$(".filter-chip").forEach(button => {
    button.addEventListener("click", () => {
        if (currentType !== "anime") return;

        $$(".filter-chip").forEach(chip => {
            chip.classList.remove("active");
        });

        button.classList.add("active");

        currentFilter = button.dataset.filter;
        currentQuery = "";
        searchInput.value = "";

        loadData(true);
    });
});


/* ================= SORT ================= */

$("#sortSelect").addEventListener("change", () => {
    if (currentPage === "favorites") {
        renderFavorites();
    } else {
        renderCatalog();
    }
});


/* ================= LOAD MORE ================= */

loadMoreBtn.addEventListener("click", () => {
    if (isLoading || !hasNextPage) return;

    currentPageNumber++;
    loadData(false);
});


/* ================= FAVORITES ================= */

function saveFavorites() {
    try {
        localStorage.setItem(
            "animeverse_favorites",
            JSON.stringify(favorites)
        );
    } catch (error) {
        console.error(
            "Unable to save favorites:",
            error
        );
    }
}

function toggleFavorite(item, type) {
    if (!item?.mal_id) return;

    const key = favoriteKey(item, type);

    const index = favorites.findIndex(
        fav => fav.key === key
    );

    if (index >= 0) {
        favorites.splice(index, 1);
    } else {
        favorites.push({
            key,
            type,
            item
        });
    }

    saveFavorites();

    if (currentPage === "favorites") {
        renderFavorites();

    } else if (currentQuery) {
        const cards = catalog.querySelectorAll(".card");

        cards.forEach(card => {
            if (
                Number(card.dataset.id) === Number(item.mal_id) &&
                card.dataset.type === type
            ) {
                const button = card.querySelector(".favorite-btn");

                if (button) {
                    const saved = isFavorite(item, type);

                    button.classList.toggle("saved", saved);
                    button.textContent = saved ? "♥" : "♡";
                }
            }
        });

    } else {
        renderCatalog();
    }

    const detailButton = $("#detailFavBtn");

    if (detailButton) {
        detailButton.textContent = isFavorite(item, type)
            ? "♥ Remove Favorite"
            : "♡ Add Favorite";
    }
}

function renderFavorites() {
    let items = [...favorites];

    const sort = $("#sortSelect").value;

    if (sort === "score") {
        items.sort(
            (a, b) => (b.item.score || 0) - (a.item.score || 0)
        );
    }

    if (sort === "favorites") {
        items.sort(
            (a, b) =>
                (b.item.favorites || 0) -
                (a.item.favorites || 0)
        );
    }

    $("#resultCount").textContent =
        `${items.length} saved items`;

    $("#pageInfo").textContent = "Local Library";

    loadMoreBtn.style.display = "none";

    if (!items.length) {
        catalog.innerHTML = `
            <div class="empty">
                <h3>Your library is empty ♡</h3>
                <p>
                    Add your favorite anime, manga,
                    or characters here.
                </p>
            </div>
        `;
        return;
    }

    catalog.innerHTML = items.map(fav =>
        createCard(fav.item, fav.type)
    ).join("");
}


/* ================= TMDB ANIME MATCHING ================= */

async function findTMDBAnime(item) {
    const titles = [
        item.title_english,
        item.title,
        item.title_japanese
    ].filter(Boolean);

    for (const title of [...new Set(titles)]) {
        const query = encodeURIComponent(title);

        // Search TV
        const tvResult = await tmdbRequest(
            `/search/tv?query=${query}` +
            `&language=en-US&page=1&include_adult=false`
        );

        const tvMatch = (tvResult.results || []).find(entry => {
            const names = [
                entry.name,
                entry.original_name
            ];

            return (
                entry.original_language === "ja" &&
                names.some(name =>
                    normalizeTitle(name) === normalizeTitle(title)
                )
            );
        });

        if (tvMatch) {
            return {
                id: tvMatch.id,
                type: "tv"
            };
        }

        // Search movie
        const movieResult = await tmdbRequest(
            `/search/movie?query=${query}` +
            `&language=en-US&page=1&include_adult=false`
        );

        const movieMatch = (movieResult.results || []).find(entry => {
            const names = [
                entry.title,
                entry.original_title
            ];

            return (
                entry.original_language === "ja" &&
                names.some(name =>
                    normalizeTitle(name) === normalizeTitle(title)
                )
            );
        });

        if (movieMatch) {
            return {
                id: movieMatch.id,
                type: "movie"
            };
        }
    }

    return null;
}


/* ================= WATCH AVAILABILITY ================= */

async function getWatchAvailability(item) {
    if (watchCache.has(item.mal_id)) {
        return watchCache.get(item.mal_id);
    }

    const match = await findTMDBAnime(item);

    if (!match) {
        return {
            status: "unknown",
            message: "Streaming information could not be verified."
        };
    }

    const result = await tmdbRequest(
        `/${match.type}/${match.id}/watch/providers`
    );

    const indonesia = result.results?.[WATCH_REGION];

    if (!indonesia) {
        return {
            status: "unavailable",
            message: "No streaming provider is listed for Indonesia."
        };
    }

    const categories = [
        ["flatrate", "Subscription"],
        ["free", "Free"],
        ["ads", "With Ads"],
        ["rent", "Rent"],
        ["buy", "Buy"]
    ];

    const providers = categories.flatMap(([key, label]) =>
        (indonesia[key] || []).map(provider => ({
            name: provider.provider_name,
            category: label,
            logo: provider.logo_path
                ? `https://image.tmdb.org/t/p/w92${provider.logo_path}`
                : ""
        }))
    );

    const data = providers.length
        ? {
            status: "available",
            providers,
            link: safeURL(indonesia.link || "")
        }
        : {
            status: "unavailable",
            message: "No streaming options are listed in Indonesia."
        };

    watchCache.set(item.mal_id, data);

    return data;
}

async function renderWatchAvailability(item) {
    const section = document.createElement("section");

    section.className = "watch-section";

    section.innerHTML = `
        <h3>Where to Watch</h3>
        <p class="watch-status">
            Checking availability...
        </p>
    `;

    try {
        const data = await getWatchAvailability(item);

        if (data.status === "available") {
            section.innerHTML = `
                <h3>Where to Watch 🇮🇩</h3>

                <p class="watch-status watch-success">
                    AVAILABLE IN INDONESIA
                </p>

                ${data.providers.map(provider => `
                    <div class="watch-provider">
                        ${provider.logo ? `
                            <img
                                src="${escapeHTML(provider.logo)}"
                                alt=""
                                loading="lazy"
                            >
                        ` : ""}

                        <div>
                            <strong>
                                ${escapeHTML(provider.name)}
                            </strong>

                            <small>
                                ${escapeHTML(provider.category)}
                            </small>
                        </div>
                    </div>
                `).join("")}

                ${data.link ? `
                    <a
                        class="watch-link"
                        href="${escapeHTML(data.link)}"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        VIEW WATCH OPTIONS ↗
                    </a>
                ` : ""}

                <p class="watch-note">
                    Streaming data provided by JustWatch via TMDB.
                </p>
            `;

        } else {
            section.innerHTML = `
                <h3>Where to Watch</h3>

                <p class="watch-status watch-error">
                    ${escapeHTML(data.message)}
                </p>
            `;
        }

    } catch (error) {
        section.innerHTML = `
            <h3>Where to Watch</h3>

            <p class="watch-status">
                ${escapeHTML(error.message)}
            </p>
        `;
    }

    return section;
}


/* ================= ANIME CHARACTERS ================= */

async function loadAnimeCharacters(
    animeId,
    container,
    detailId
) {
    container.innerHTML = `
        <div class="characters-loading">
            ✦ Loading anime characters...
        </div>
    `;

    try {
        const result = await apiRequest(
            `/anime/${animeId}/characters`
        );

        if (detailId !== activeDetailId) return;

        const characters = Array.isArray(result.data)
            ? result.data
            : [];

        if (!characters.length) {
            container.innerHTML = `
                <p class="characters-empty">
                    Character information is not available.
                </p>
            `;
            return;
        }

        const mainCharacters = characters.filter(entry =>
            String(entry.role || "").toLowerCase() === "main"
        );

        const supportingCharacters = characters.filter(entry =>
            String(entry.role || "").toLowerCase() === "supporting"
        );

        function renderCharacterGroup(title, entries) {
            if (!entries.length) return "";

            return `
                <div class="character-group">
                    <h4>${title}</h4>

                    <div class="char-grid">
                        ${entries.map(entry => {
                            const character = entry.character || {};

                            const name =
                                character.name || "Unknown Character";

                            const image = safeURL(
                                imageOf(character)
                            );

                            return `
                                <article class="char-card">
                                    <img
                                        src="${escapeHTML(image)}"
                                        alt="${escapeHTML(name)}"
                                        loading="lazy"
                                        onerror="this.style.opacity='.15'"
                                    >

                                    <div class="char-info">
                                        <div class="char-name">
                                            ${escapeHTML(name)}
                                        </div>

                                        <div class="char-role">
                                            ${escapeHTML(
                                                entry.role || "Character"
                                            )}
                                        </div>
                                    </div>
                                </article>
                            `;
                        }).join("")}
                    </div>
                </div>
            `;
        }

        container.innerHTML = `
            ${renderCharacterGroup(
                "Main Characters",
                mainCharacters
            )}

            ${renderCharacterGroup(
                "Supporting Characters",
                supportingCharacters
            )}
        `;

        if (
            !mainCharacters.length &&
            !supportingCharacters.length
        ) {
            container.innerHTML = `
                <p class="characters-empty">
                    Character information is not available.
                </p>
            `;
        }

    } catch (error) {
        if (detailId !== activeDetailId) return;

        console.error("Character loading error:", error);

        container.innerHTML = `
            <p class="characters-empty">
                Unable to load characters right now.
            </p>
        `;
    }
}


/* ================= DETAIL MODAL ================= */

function closeModal() {
    activeDetailId++;

    modal.classList.remove("show");
    document.body.style.overflow = "";
}

async function openDetail(id, type) {
    const detailId = ++activeDetailId;

    modal.classList.add("show");
    document.body.style.overflow = "hidden";

    modalContent.innerHTML = `
        <div class="loading">
            Loading details...
        </div>
    `;

    try {
        const result = await apiRequest(
            `/${type}/${id}/full`
        );

        if (detailId !== activeDetailId) return;

        const item = result.data;

        if (!item) {
            throw new Error("Details not found.");
        }

        const title = getTitle(item, type);
        const image = safeURL(imageOf(item));

        let info = "";
        let about = "";

        if (type === "anime") {
            info = `
                <p>
                    ⭐ Score:
                    ${escapeHTML(item.score ?? "N/A")}
                </p>

                <p>
                    📺 Episodes:
                    ${escapeHTML(item.episodes ?? "Unknown")}
                </p>

                <p>
                    🎬 Type:
                    ${escapeHTML(item.type || "Unknown")}
                </p>

                <p>
                    📅 Status:
                    ${escapeHTML(item.status || "Unknown")}
                </p>

                <p>
                    🏢 Studio:
                    ${escapeHTML(
                        (item.studios || [])
                            .map(studio => studio.name)
                            .join(", ") || "Unknown"
                    )}
                </p>

                <p>
                    ♥ Favorites:
                    ${escapeHTML(formatNumber(item.favorites))}
                </p>
            `;

            about = item.synopsis || "No synopsis available.";

        } else if (type === "manga") {
            info = `
                <p>
                    ⭐ Score:
                    ${escapeHTML(item.score ?? "N/A")}
                </p>

                <p>
                    📖 Chapters:
                    ${escapeHTML(item.chapters ?? "Unknown")}
                </p>

                <p>
                    📚 Volumes:
                    ${escapeHTML(item.volumes ?? "Unknown")}
                </p>

                <p>
                    📅 Status:
                    ${escapeHTML(item.status || "Unknown")}
                </p>

                <p>
                    ♥ Favorites:
                    ${escapeHTML(formatNumber(item.favorites))}
                </p>
            `;

            about = item.synopsis || "No synopsis available.";

        } else {
            info = `
                <p>
                    ♥ Favorites:
                    ${escapeHTML(formatNumber(item.favorites))}
                </p>

                <p>
                    🏷️ Nicknames:
                    ${escapeHTML(
                        (item.nicknames || []).join(", ") || "-"
                    )}
                </p>
            `;

            about = item.about || "No biography available.";
        }

        const saved = isFavorite(item, type);

        modalContent.innerHTML = `
            <div class="detail-layout">
                <div>
                    <img
                        src="${escapeHTML(image)}"
                        alt="${escapeHTML(title)}"
                        class="detail-image"
                    >
                </div>

                <div>
                    <h2 class="detail-title">
                        ${escapeHTML(title)}
                    </h2>

                    <div class="detail-info">
                        ${info}
                    </div>

                    <div class="detail-about">
                        ${escapeHTML(about)}
                    </div>

                    ${type === "anime" ? `
                        <section class="detail-characters">
                            <h3 class="characters-title">
                                Anime Characters
                            </h3>

                            <div id="characterList">
                                <p class="characters-loading">
                                    Loading characters...
                                </p>
                            </div>
                        </section>
                    ` : ""}

                    <button
                        type="button"
                        class="detail-favorite"
                        id="detailFavBtn"
                    >
                        ${saved
                            ? "♥ Remove Favorite"
                            : "♡ Add Favorite"}
                    </button>

                    <div id="watchSectionSlot"></div>
                </div>
            </div>
        `;

        $("#detailFavBtn")?.addEventListener("click", () => {
            toggleFavorite(item, type);
        });

        if (type === "anime") {
            const characterContainer = $("#characterList");

            if (characterContainer) {
                loadAnimeCharacters(
                    id,
                    characterContainer,
                    detailId
                );
            }

            const watchSlot = $("#watchSectionSlot");

            if (watchSlot) {
                const watchUI = await renderWatchAvailability(item);

                if (detailId === activeDetailId) {
                    watchSlot.replaceWith(watchUI);
                }
            }
        }

    } catch (error) {
        if (detailId !== activeDetailId) return;

        modalContent.innerHTML = `
            <div class="empty">
                <h3>Unable to load details.</h3>
                <p>${escapeHTML(error.message)}</p>
            </div>
        `;
    }
}


/* ================= EVENTS ================= */

$$(".nav-btn").forEach(button => {
    button.addEventListener("click", () => {
        navigate(button.dataset.page);
    });
});

catalog.addEventListener("click", event => {
    const favoriteButton = event.target.closest(
        ".favorite-btn"
    );

    if (favoriteButton) {
        event.stopPropagation();

        const id = favoriteButton.dataset.favId;
        const type = favoriteButton.dataset.favType;

        const item = findItemById(id, type);

        if (item) {
            toggleFavorite(item, type);
        }

        return;
    }

    const card = event.target.closest(".card");

    if (card) {
        openDetail(
            card.dataset.id,
            card.dataset.type
        );
    }
});

modalClose.addEventListener("click", closeModal);
modalBackdrop.addEventListener("click", closeModal);

document.addEventListener("keydown", event => {
    if (
        event.key === "Escape" &&
        modal.classList.contains("show")
    ) {
        closeModal();
    }
});


/* ================= INITIALIZE ================= */

loadData(true);
