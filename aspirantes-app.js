"use strict";

/* ==========================================================
   VillaTV – Guía de Formativas
   1. Utilidades
   2. Filtros y elegibilidad
   3. Tarjetas y fichas
   4. Mapa interactivo (carga diferida)
   5. Inicio y eventos
   ========================================================== */

const ID = (id) => document.getElementById(id);
const RAMAS = ["Mixta", "Femenina", "Masculina", "Sin confirmar"];

const estadoApp = {
    datos: null,
    resultados: [],
    filtros: {},
    vista: "lista",
    mapa: null,
    marcadores: null,
    puntos: new Map(),
    cargandoMapa: null,
    cargandoLeaflet: null,
    miniMapa: null,
    fichaToken: 0,
    posicionUsuario: null
};

/* 1. Utilidades */

function escapar(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, (caracter) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;",
        '"': "&quot;", "'": "&#39;"
    })[caracter]);
}

function normalizar(valor) {
    return String(valor ?? "").normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function urlSegura(valor) {
    if (!valor) return "";
    try {
        const url = new URL(valor, window.location.href);
        return ["http:", "https:"].includes(url.protocol) ? url.href : "";
    } catch {
        return "";
    }
}

function enlace(url, nombre, clase = "accion") {
    const destino = urlSegura(url);
    if (!destino) return "";
    return `<a class="${escapar(clase)}" href="${escapar(destino)}"
               target="_blank" rel="noopener noreferrer">${escapar(nombre)}</a>`;
}

function coordenadasValidas(club) {
    return Number.isFinite(club.lat) && Number.isFinite(club.lon)
        && Math.abs(club.lat) <= 90 && Math.abs(club.lon) <= 180;
}

function urlMapa(club) {
    let destino;
    if (coordenadasValidas(club)) {
        destino = `${club.lat},${club.lon}`;
    } else {
        destino = [club.direccion, club.barrio, club.departamento, "Uruguay"]
            .filter(Boolean).join(", ");
        if (!club.direccion) return "";
    }
    return "https://www.google.com/maps/search/?api=1&query="
        + encodeURIComponent(destino);
}

function urlWhatsApp(numero, club) {
    if (!/^598\d{8}$/.test(String(numero ?? ""))) return "";
    const mensaje = `Hola, vi la guía de formativas de VillaTV y quisiera consultar por los llamados de ${club.nombre}.`;
    return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
}

function iniciales(nombre) {
    const palabras = nombre.split(/\s+/).filter(Boolean);
    if (palabras.length === 1) return palabras[0].slice(0, 2).toUpperCase();
    return palabras.filter(p => !["de", "y", "del"].includes(p.toLowerCase()))
        .slice(0, 3).map(p => p[0]).join("").toUpperCase();
}

// Compatibilidad con los IDs de la versión anterior. Los nuevos JSON usan
// directamente los códigos VillaTV de tres caracteres (mayúsculas).
const CODIGOS_ANTERIORES = Object.freeze({
    "25-de-agosto": "25A",
    "aguada": "AGU",
    "albatros": "ALB",
    "atenas": "ATE",
    "albion": "APA",
    "ateneo": "API",
    "auriblanco": "AUR",
    "bigua": "BIG",
    "bohemios": "BOH",
    "capitol": "CPT",
    "capurro": "CPR",
    "colon": "COL",
    "cordon": "COR",
    "danubio": "DAN",
    "defensor-sporting": "DSC",
    "defensores-de-maronas": "DMA",
    "deportivo-maldonado": "CDM",
    "deportivo-paysandu": "DPA",
    "goes": "GOE",
    "hebraica-y-macabi": "HYM",
    "juventud": "JLP",
    "lagomar": "LAG",
    "larranaga": "LGA",
    "larre-borges": "LBO",
    "layva": "LAY",
    "malvin": "MAL",
    "marne": "MNE",
    "miramar": "MMI",
    "montevideo": "MON",
    "nacional": "CNF",
    "nautico": "NAU",
    "olimpia": "OLI",
    "olivol-mundial": "OMU",
    "penarol": "CAP",
    "plaza-helvetico": "PHE",
    "reducto": "RED",
    "remeros": "REM",
    "san-telmo-rapido-sport": "STR",
    "sayago": "SAY",
    "sparta": "SPA",
    "stockolmo": "STO",
    "tabare": "TAB",
    "trouville": "TRO",
    "union-atletica": "UAT",
    "urunday-universitario": "UUN",
    "urupan": "UPA",
    "verdirrojo": "VER",
    "welcome": "WEL",
    "yale": "YAL",
    "olivol": "OMU"
});

function codigoClub(id) {
    const valor = String(id ?? "").trim();
    if (/^[A-Za-z0-9]{3}$/.test(valor)) return valor.toUpperCase();
    return Object.prototype.hasOwnProperty.call(CODIGOS_ANTERIORES, valor)
        ? CODIGOS_ANTERIORES[valor] : "";
}

function rutaEscudo(id) {
    const codigo = codigoClub(id);
    return codigo ? `/assets/escudos/${codigo}.png` : "";
}

function escudo(club) {
    // Una ruta explícita de la planilla tiene prioridad. Si se deja vacía,
    // el archivo PNG con el ID del club se encuentra automáticamente.
    const ruta = urlSegura(club.escudo || rutaEscudo(club.id));
    const sigla = codigoClub(club.id) || iniciales(club.nombre);
    return `<span class="escudo" data-iniciales="${escapar(sigla)}">
        ${ruta ? `<img loading="lazy" src="${escapar(ruta)}" alt="">` : escapar(sigla)}
    </span>`;
}

function ubicarTexto(club) {
    return [club.barrio, club.departamento].filter(Boolean).filter(
        (v, i, valores) => valores.indexOf(v) === i
    ).join(" · ");
}

function nombreCategoria(categoria) {
    if (categoria === "General") return "Convocatoria general";
    return categoria.replace(/ (MIX|M|F)$/, "");
}

function datosEdad(categoria) {
    if (categoria.categoria === "Escuelita") {
        if (categoria.edad_min != null && categoria.edad_max != null) {
            return `${categoria.edad_min} a ${categoria.edad_max} años`;
        }
        if (categoria.edad_min != null) {
            return `Desde ${categoria.edad_min} años; edad máxima a consultar`;
        }
        return "Edades a consultar";
    }
    if (categoria.desde != null && categoria.hasta != null) {
        const rango = categoria.desde === categoria.hasta
            ? categoria.desde : `${categoria.desde}–${categoria.hasta}`;
        return `Generaciones ${rango}${categoria.edades_verificadas ? "" : " (orientativas)"}`;
    }
    return "Generaciones a consultar";
}

/* 2. Filtros y elegibilidad */

// Los enlaces compartidos antes de la versión 2.4 también siguen funcionando.
function normalizarSexo(sexo) {
    const valor = normalizar(sexo).trim();
    if (["femenino", "femenina", "mujer"].includes(valor)) {
        return "Femenino";
    }
    if (["masculino", "masculina", "varon"].includes(valor)) {
        return "Masculino";
    }
    return "";
}

function evaluarCategoria(categoria, filtros, temporada) {
    if (filtros.estado === "abiertos" && categoria.estado !== "Abierto") return null;
    if (filtros.estado === "pendientes" &&
        !["Por confirmar", "Sin información"].includes(categoria.estado)) return null;

    let elegibilidadPendiente = false;

    const sexo = normalizarSexo(filtros.sexo);
    if (sexo) {
        const rama = sexo === "Femenino" ? "Femenina" : "Masculina";
        if (categoria.rama === "Sin confirmar") {
            elegibilidadPendiente = true;
        } else if (categoria.rama !== rama && categoria.rama !== "Mixta") {
            return null;
        }
    }

    if (filtros.anio) {
        const anio = Number(filtros.anio);
        if (categoria.categoria === "Escuelita") {
            // La edad corresponde al año de la temporada, no al día de cumpleaños.
            const edad = temporada - anio;
            if (categoria.edad_min != null && edad < categoria.edad_min) return null;
            if (categoria.edad_max != null && edad > categoria.edad_max) return null;
            if (categoria.edad_min == null || categoria.edad_max == null ||
                !categoria.edades_verificadas) elegibilidadPendiente = true;
        } else {
            if (categoria.desde != null && anio < categoria.desde) return null;
            if (categoria.hasta != null && anio > categoria.hasta) return null;
            if (categoria.desde == null || categoria.hasta == null ||
                !categoria.edades_verificadas) elegibilidadPendiente = true;
        }
    }

    return { categoria, elegibilidadPendiente };
}

function estadoResultado(coincidencias) {
    if (coincidencias.some(r => r.categoria.estado === "Abierto" && !r.elegibilidadPendiente)) {
        return { clase: "abierto", texto: "Llamado abierto", prioridad: 0 };
    }
    if (coincidencias.some(r => r.categoria.estado === "Abierto")) {
        return { clase: "consulta", texto: "Elegibilidad a consultar", prioridad: 1 };
    }
    if (coincidencias.some(r => r.categoria.estado === "Por confirmar")) {
        return { clase: "consulta", texto: "Llamado a confirmar", prioridad: 2 };
    }
    if (coincidencias.some(r => r.categoria.estado === "Cerrado")) {
        return { clase: "cerrado", texto: "Llamado cerrado", prioridad: 3 };
    }
    return { clase: "neutro", texto: "Sin información", prioridad: 4 };
}

function buscarClubes(datos, filtros) {
    const consulta = normalizar(filtros.buscar).trim();

    return datos.clubes
        .filter(club => {
            const texto = normalizar([club.nombre, club.barrio, club.direccion, club.departamento, codigoClub(club.id)]
                .filter(Boolean).join(" "));
            return texto.includes(consulta)
                && (!filtros.departamento || club.departamento === filtros.departamento);
        })
        .map(club => {
            const coincidencias = club.categorias
                .map(c => evaluarCategoria(c, filtros, datos.temporada))
                .filter(Boolean);
            return { club, coincidencias, estado: estadoResultado(coincidencias) };
        })
        .filter(resultado => resultado.coincidencias.length
            || (filtros.estado === "todos" && !normalizarSexo(filtros.sexo) && !filtros.anio))
        .sort((a, b) => a.estado.prioridad - b.estado.prioridad
            || a.club.nombre.localeCompare(b.club.nombre, "es"));
}

/* 3. Tarjetas, contactos y fichas */

function estadoCategoria(registro) {
    const { categoria, elegibilidadPendiente } = registro;
    if (categoria.estado === "Abierto") {
        return elegibilidadPendiente
            ? { clase: "consulta", texto: "Elegibilidad a consultar" }
            : { clase: "abierto", texto: "Abierto" };
    }
    if (categoria.estado === "Por confirmar") {
        return { clase: "consulta", texto: "Por confirmar" };
    }
    if (categoria.estado === "Cerrado") {
        return { clase: "cerrado", texto: "Cerrado" };
    }
    return { clase: "neutro", texto: "Sin información" };
}

function etiquetaEstado(estado) {
    return `<span class="estado ${estado.clase}">${escapar(estado.texto)}</span>`;
}

function grupoCategorias(coincidencias) {
    if (!coincidencias.length) return '<p class="ubicacion">Sin categorías informadas.</p>';

    return RAMAS.map(rama => {
        const registros = coincidencias.filter(r => r.categoria.rama === rama);
        if (!registros.length) return "";
        const chips = registros.map(registro => {
            const estado = estadoCategoria(registro);
            const c = registro.categoria;
            const nombre = c.categoria === "Escuelita" && c.edad_min != null
                ? `Escuelita · desde ${c.edad_min}` : nombreCategoria(c.categoria);
            return `<span class="chip ${estado.clase}" title="${escapar(estado.texto)}">${escapar(nombre)}</span>`;
        }).join("");
        return `<div class="rama"><span class="rama-label">${escapar(rama)}</span>
                    <div class="chips">${chips}</div></div>`;
    }).join("");
}

function contactosInstagram(club, sexo, tieneFemenino) {
    sexo = normalizarSexo(sexo);
    if (sexo === "Femenino") {
        return [{ url: club.instagram_femenino || club.instagram, nombre: "Instagram" }];
    }
    if (sexo === "Masculino") return [{ url: club.instagram, nombre: "Instagram" }];
    const contactos = [{ url: club.instagram, nombre: "Instagram" }];
    if (tieneFemenino && club.instagram_femenino && club.instagram_femenino !== club.instagram) {
        contactos.push({ url: club.instagram_femenino, nombre: "Instagram Fem" });
    }
    return contactos;
}

function botonesContacto(resultado, ampliado = false) {
    const { club, coincidencias } = resultado;
    const sexo = normalizarSexo(estadoApp.filtros.sexo);
    const tieneFemenino = coincidencias.some(r => r.categoria.rama === "Femenina");

    const categoriaTelefono = coincidencias.flatMap(r => [
        r.categoria.whatsapp1, r.categoria.whatsapp2
    ]).find(Boolean);

    const telefono = sexo === "Femenino"
        ? club.whatsapp_femenino || categoriaTelefono || club.whatsapp
        : club.whatsapp || categoriaTelefono;

    let html = enlace(urlWhatsApp(telefono, club), "WhatsApp", "accion accion-whatsapp");
    html += contactosInstagram(club, sexo, tieneFemenino)
        .map(c => enlace(c.url, c.nombre)).join("");
    html += enlace(urlMapa(club), "Ubicación");

    if (ampliado) {
        if (!sexo && tieneFemenino && club.whatsapp_femenino && club.whatsapp_femenino !== telefono) {
            html += enlace(urlWhatsApp(club.whatsapp_femenino, club), "WhatsApp Fem", "accion accion-whatsapp");
        }
        html += enlace(club.web, "Web / formulario");
    }
    return html;
}

function tarjeta(resultado) {
    const { club, coincidencias, estado } = resultado;
    return `
        <article class="tarjeta">
            <div class="tarjeta-encabezado">
                ${escudo(club)}
                <div class="tarjeta-identidad">
                    <h4>${escapar(club.nombre)}</h4>
                    <span class="ubicacion">${escapar(ubicarTexto(club))}</span>
                </div>
            </div>
            ${etiquetaEstado(estado)}
            <div class="categorias">${grupoCategorias(coincidencias)}</div>
            <div class="tarjeta-acciones">${botonesContacto(resultado)}</div>
            <button class="abrir-ficha" type="button" data-ficha="${escapar(club.id)}">
                Ver ficha completa →
            </button>
        </article>`;
}

function renderizarLista() {
    const grupos = [
        { titulo: "Llamados abiertos", prioridades: [0] },
        { titulo: "Opciones a consultar", prioridades: [1, 2] },
        { titulo: "Llamados cerrados", prioridades: [3] },
        { titulo: "Sin información", prioridades: [4] }
    ];

    ID("lista-clubes").innerHTML = grupos.map(grupo => {
        const resultados = estadoApp.resultados.filter(r => grupo.prioridades.includes(r.estado.prioridad));
        if (!resultados.length) return "";
        return `<section class="grupo-resultados">
                    <h3>${grupo.titulo} (${resultados.length})</h3>
                    <div class="cuadricula">${resultados.map(tarjeta).join("")}</div>
                </section>`;
    }).join("");
}

function fichaRegistro(registro, club) {
    const c = registro.categoria;
    const estado = estadoCategoria(registro);
    return `
      <section class="ficha-registro">
        <div class="ficha-categoria-cabecera">
            <h4>${escapar(nombreCategoria(c.categoria))} · ${escapar(c.rama)}</h4>
            ${etiquetaEstado(estado)}
        </div>
        <p>${escapar(datosEdad(c))}</p>
        ${c.horarios ? `<p><strong>Horarios:</strong> ${escapar(c.horarios)}</p>` : ""}
        ${c.nota ? `<p>${escapar(c.nota)}</p>` : ""}
        <div class="tarjeta-acciones">
            ${enlace(urlWhatsApp(c.whatsapp1, club), "WhatsApp 1", "accion accion-whatsapp")}
            ${enlace(urlWhatsApp(c.whatsapp2, club), "WhatsApp 2", "accion accion-whatsapp")}
            ${enlace(c.publicacion, "Publicación original")}
            ${enlace(c.formulario, "Formulario")}
        </div>
      </section>`;
}

function abrirFicha(id) {
    const resultado = estadoApp.resultados.find(r => r.club.id === id);
    if (!resultado) return;
    const { club, coincidencias } = resultado;
    ID("ficha-identidad").innerHTML = `<div class="tarjeta-encabezado">
        ${escudo(club)}
        <div><h2 id="ficha-titulo">${escapar(club.nombre)}</h2>
            <span class="ubicacion">${escapar(ubicarTexto(club))}</span></div>
    </div>`;
    // Cada apertura destruye el minimapa anterior y cancela su carga pendiente.
    cerrarMiniMapa();
    const tieneMapa = coordenadasValidas(club);
    ID("ficha-contenido").innerHTML = `
        <div class="ficha-distribucion ${tieneMapa ? "" : "sin-mapa"}">
            <div class="ficha-datos">
                ${club.direccion ? `<p><strong>Dirección:</strong> ${escapar(club.direccion)}</p>` : ""}
                <div class="tarjeta-acciones">${botonesContacto(resultado, true)}</div>
                <h3>Categorías de esta búsqueda</h3>
                ${coincidencias.length
                    ? coincidencias.map(r => fichaRegistro(r, club)).join("")
                    : "<p>Sin información de convocatorias para estos filtros.</p>"}
            </div>
            ${tieneMapa ? `<aside class="ficha-ubicacion">
                <h3>Ubicación del club</h3>
                <div id="mini-mapa" aria-label="Mapa de ubicación de ${escapar(club.nombre)}"></div>
                <p id="mini-mapa-aviso" class="mini-mapa-aviso" role="status">Cargando mapa…</p>
                ${enlace(urlMapa(club), "Cómo llegar")}
            </aside>` : ""}
        </div>
    `;
    if (!ID("ficha-club").open) ID("ficha-club").showModal();
    if (tieneMapa) iniciarMiniMapa(club, resultado.estado);
}

/* 4. Mapas. Leaflet se comparte entre el mapa principal y el de la ficha. */

function cargarRecurso(tipo, url, integridad) {
    return new Promise((resolve, reject) => {
        const elemento = document.createElement(tipo === "css" ? "link" : "script");
        if (tipo === "css") {
            elemento.rel = "stylesheet";
            elemento.href = url;
        } else {
            elemento.src = url;
        }
        elemento.integrity = integridad;
        elemento.crossOrigin = "anonymous";
        const temporizador = setTimeout(() => {
            elemento.remove();
            reject(new Error("Tiempo de espera agotado"));
        }, 12000);
        elemento.onload = () => {
            clearTimeout(temporizador);
            resolve();
        };
        elemento.onerror = () => {
            clearTimeout(temporizador);
            elemento.remove();
            reject(new Error("No se pudo cargar " + url));
        };
        document.head.appendChild(elemento);
    });
}

// Una única promesa evita descargar Leaflet dos veces si se abre una ficha
// mientras el mapa principal todavía está cargando.
async function cargarLeaflet() {
    if (window.L) return window.L;
    if (!estadoApp.cargandoLeaflet) {
        estadoApp.cargandoLeaflet = (async () => {
            await cargarRecurso("css", "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
                "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=");
            await cargarRecurso("js", "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
                "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=");
            if (!window.L) throw new Error("Leaflet no está disponible");
            return window.L;
        })();
    }
    try {
        return await estadoApp.cargandoLeaflet;
    } finally {
        estadoApp.cargandoLeaflet = null;
    }
}

function capaCartografia(L, mapa) {
    return L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(mapa);
}

async function iniciarMapa() {
    if (estadoApp.mapa) return;
    if (!estadoApp.cargandoMapa) {
        estadoApp.cargandoMapa = (async () => {
            const L = await cargarLeaflet();
            const mapa = L.map("mapa", { scrollWheelZoom: false }).setView([-34.9, -56.16], 11);
            capaCartografia(L, mapa).on("tileerror", () =>
                avisoMapa("No se pudo cargar parte de la cartografía. Podés usar los enlaces de ubicación de los clubes."));
            estadoApp.mapa = mapa;
            estadoApp.marcadores = L.layerGroup().addTo(mapa);
        })();
    }
    try {
        await estadoApp.cargandoMapa;
    } finally {
        estadoApp.cargandoMapa = null;
    }
}

function cerrarMiniMapa() {
    // El token impide que una carga asíncrona dibuje un mapa de otra ficha.
    estadoApp.fichaToken++;
    if (estadoApp.miniMapa) {
        estadoApp.miniMapa.remove();
        estadoApp.miniMapa = null;
    }
}

// Una única paleta CSS mantiene sincronizados todos los puntos y la leyenda.
function colorPunto(clase) {
    const permitidas = ["abierto", "consulta", "cerrado", "neutro", "ubicacion-usuario"];
    const estado = permitidas.includes(clase) ? clase : "neutro";
    // Respaldo explícito por si la hoja de estilos todavía no está disponible.
    const respaldo = {
        abierto: "#269653",
        consulta: "#d49b28",
        cerrado: "#cc3838",
        neutro: "#737780",
        "ubicacion-usuario": "#267dff"
    };
    const colorCSS = getComputedStyle(document.documentElement)
        .getPropertyValue("--punto-" + estado).trim();
    return colorCSS || respaldo[estado];
}

async function iniciarMiniMapa(club, estado) {
    const token = estadoApp.fichaToken;
    try {
        const L = await cargarLeaflet();
        if (token !== estadoApp.fichaToken || !ID("ficha-club").open || !ID("mini-mapa")) return;
        const posicion = [club.lat, club.lon];
        const mapa = L.map("mini-mapa", {
            scrollWheelZoom: false,
            zoomControl: true
        }).setView(posicion, 16);
        estadoApp.miniMapa = mapa;
        const mensaje = ID("mini-mapa-aviso");
        const capa = capaCartografia(L, mapa);
        capa.once("load", () => {
            if (token === estadoApp.fichaToken && mensaje.textContent === "Cargando mapa…") {
                mensaje.hidden = true;
            }
        });
        capa.on("tileerror", () => {
            if (token === estadoApp.fichaToken) {
                mensaje.textContent = "No se pudo cargar parte del mapa. Usá Cómo llegar.";
                mensaje.hidden = false;
            }
        });
        L.circleMarker(posicion, {
            radius: 10,
            color: "#fff",
            weight: 3,
            fillColor: colorPunto(estado.clase),
            fillOpacity: 1
        }).addTo(mapa).bindTooltip(escapar(club.nombre), { direction: "top", offset: [0, -10] });
        requestAnimationFrame(() => {
            if (token === estadoApp.fichaToken && estadoApp.miniMapa === mapa) {
                mapa.invalidateSize();
                mapa.setView(posicion, 16);
            }
        });
    } catch (error) {
        if (token !== estadoApp.fichaToken || !ID("mini-mapa-aviso")) return;
        ID("mini-mapa-aviso").textContent = "Mapa no disponible. Usá el enlace Cómo llegar.";
        console.warn("Minimapa no disponible:", error);
    }
}

function avisoMapa(texto) {
    ID("aviso-mapa").textContent = texto;
    ID("aviso-mapa").hidden = !texto;
}

function renderizarListaMapa() {
    ID("lista-mapa").innerHTML = estadoApp.resultados.map(({club, estado, coincidencias}) => `
        <article class="mapa-item">
            <div class="mapa-identidad">
                ${escudo(club)}
                <div>
                    <h4>${escapar(club.nombre)}</h4>
                    <span class="ubicacion">${escapar(ubicarTexto(club))}</span>
                </div>
            </div>
            ${etiquetaEstado(estado)}
            <div class="mapa-categorias">${coincidencias.map(r => {
                const estado = estadoCategoria(r);
                return `<span class="chip ${estado.clase}" title="${escapar(estado.texto)}">${escapar(
                    r.categoria.categoria === "General" ? "General · " + r.categoria.rama : r.categoria.categoria
                )}</span>`;
            }).join("")}</div>
            <div class="mapa-item-acciones">
                ${coordenadasValidas(club) ? `<button type="button" class="accion" data-ubicar="${escapar(club.id)}">Ubicar</button>` : ""}
                <button type="button" class="accion" data-ficha="${escapar(club.id)}">Ver ficha</button>
                ${enlace(urlMapa(club), "Cómo llegar")}
            </div>
        </article>`).join("");
}

async function renderizarMapa() {
    renderizarListaMapa();
    if (!estadoApp.resultados.length) return;
    try {
        avisoMapa("");
        await iniciarMapa();
        if (estadoApp.vista !== "mapa") return;
        const L = window.L;
        const mapa = estadoApp.mapa;
        mapa.invalidateSize();
        estadoApp.marcadores.clearLayers();
        estadoApp.puntos.clear();
        const limites = [];

        for (const resultado of estadoApp.resultados) {
            const { club, estado } = resultado;
            if (!coordenadasValidas(club)) continue;
            const color = colorPunto(estado.clase);
            const punto = L.circleMarker([club.lat, club.lon], {
                radius: 9, color: "#fff", weight: 2, fillColor: color, fillOpacity: 1
            }).addTo(estadoApp.marcadores);
            punto.bindPopup(`<strong>${escapar(club.nombre)}</strong>
                <p>${escapar(estado.texto)}</p>
                <button type="button" data-ficha="${escapar(club.id)}">Ver ficha</button>`);
            estadoApp.puntos.set(club.id, punto);
            limites.push([club.lat, club.lon]);
        }

        if (limites.length === 1) mapa.setView(limites[0], 15);
        else if (limites.length > 1) mapa.fitBounds(limites, { padding: [28, 28], maxZoom: 14 });
        else avisoMapa("No hay coordenadas disponibles para estos resultados.");
    } catch (error) {
        console.warn("Mapa no disponible:", error);
        avisoMapa("No se pudo cargar el mapa. La lista de clubes y los enlaces GPS siguen disponibles.");
    }
}

// Se guarda solamente la preferencia de vista, no los filtros ni la ubicación.
function guardarVista(vista) {
    try {
        localStorage.setItem("villa-guia-vista-v24", vista);
    } catch {
        // El navegador puede tener el almacenamiento deshabilitado.
    }
}

function vistaGuardada() {
    try {
        return localStorage.getItem("villa-guia-vista-v24");
    } catch {
        return null;
    }
}

function vistaInicial(vistaURL, preferencia) {
    if (["mapa", "lista"].includes(vistaURL)) {
        return vistaURL;
    }
    if (["mapa", "lista"].includes(preferencia)) {
        return preferencia;
    }
    return "mapa";
}

function cambiarVista(vista, guardar = true) {
    estadoApp.vista = vista;
    const mapa = vista === "mapa";
    ID("vista-lista").classList.toggle("activa", !mapa);
    ID("vista-mapa").classList.toggle("activa", mapa);
    ID("vista-lista").setAttribute("aria-pressed", String(!mapa));
    ID("vista-mapa").setAttribute("aria-pressed", String(mapa));
    ID("lista-clubes").hidden = mapa;
    ID("panel-mapa").hidden = !mapa || !estadoApp.resultados.length;
    if (mapa && estadoApp.resultados.length) renderizarMapa();
    if (guardar) guardarVista(vista);
    actualizarURL();
}

async function mostrarMiUbicacion() {
    if (!navigator.geolocation) {
        avisoMapa("Tu navegador no permite obtener la ubicación.");
        return;
    }
    const boton = ID("mi-ubicacion");
    boton.disabled = true;
    try {
        const posicion = await new Promise((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, {
                enableHighAccuracy: false, timeout: 12000, maximumAge: 30000
            }));
        if (estadoApp.vista !== "mapa") return;
        await iniciarMapa();
        if (estadoApp.vista !== "mapa") return;
        const L = window.L;
        const punto = [posicion.coords.latitude, posicion.coords.longitude];
        if (estadoApp.posicionUsuario) estadoApp.posicionUsuario.remove();
        estadoApp.posicionUsuario = L.circleMarker(punto, {
            radius: 9,
            color: "#fff",
            weight: 2,
            fillColor: colorPunto("ubicacion-usuario"),
            fillOpacity: 1
        }).addTo(estadoApp.mapa).bindTooltip("Tu ubicación");
        estadoApp.mapa.setView(punto, 13);
        avisoMapa("");
    } catch {
        avisoMapa("No se pudo obtener tu ubicación. Revisá los permisos del navegador.");
    } finally {
        boton.disabled = false;
    }
}

/* 5. Inicio, filtros y eventos */

function leerFiltros() {
    return Object.fromEntries(["sexo", "anio", "buscar", "departamento", "estado"]
        .map(id => [id, ID(id).value]));
}

function aplicarFiltros() {
    if (!estadoApp.datos) return;
    estadoApp.filtros = leerFiltros();
    estadoApp.resultados = buscarClubes(estadoApp.datos, estadoApp.filtros);
    const cantidad = estadoApp.resultados.length;
    ID("titulo-resultados").textContent = `${cantidad} ${cantidad === 1 ? "club" : "clubes"}`;
    ID("resumen-resultados").textContent =
        estadoApp.filtros.estado === "abiertos" ? "Con convocatorias abiertas según los filtros."
        : estadoApp.filtros.estado === "pendientes" ? "Convocatorias pendientes de confirmación."
        : "Directorio de clubes según los filtros.";
    ID("sin-resultados").hidden = cantidad > 0;
    renderizarLista();
    if (estadoApp.vista === "mapa") {
        ID("panel-mapa").hidden = cantidad === 0;
        if (cantidad) renderizarMapa();
    }

    actualizarURL();
}

function actualizarURL() {
    const parametros = new URLSearchParams();
    for (const [campo, valor] of Object.entries(estadoApp.filtros)) {
        if (valor && !(campo === "estado" && valor === "abiertos")) parametros.set(campo, valor);
    }
    parametros.set("vista", estadoApp.vista);
    const consulta = parametros.toString();
    history.replaceState(null, "", location.pathname + (consulta ? "?" + consulta : ""));
}

function cargarSelectores(datos) {
    for (let anio = datos.temporada - 21; anio <= datos.temporada - 4; anio++) {
        ID("anio").add(new Option(anio, anio));
    }
    const departamentos = [...new Set(datos.clubes.map(c => c.departamento).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "es"));
    for (const departamento of departamentos) {
        ID("departamento").add(new Option(departamento, departamento));
    }
    const parametros = new URLSearchParams(location.search);
    for (const id of ["sexo", "anio", "buscar", "departamento", "estado"]) {
        const valorURL = parametros.get(id);
        const valor = id === "sexo" ? normalizarSexo(valorURL) : valorURL;
        if (valor) {
            const elemento = ID(id);
            if (elemento.tagName !== "SELECT" || [...elemento.options].some(o => o.value === valor)) {
                elemento.value = valor;
            }
        }
    }
}

function prepararLogo() {
    const logo = document.querySelector(".logo-villa");
    const texto = document.querySelector(".marca-texto");
    const cargar = () => {
        logo.hidden = false;
        texto.hidden = true;
    };
    logo.addEventListener("load", cargar);
    if (logo.complete && logo.naturalWidth) cargar();
}

function vincularEventos() {
    ID("form-filtros").addEventListener("submit", evento => {
        evento.preventDefault();
        aplicarFiltros();
    });
    for (const id of ["sexo", "anio", "departamento", "estado"]) {
        ID(id).addEventListener("change", aplicarFiltros);
    }
    ID("buscar").addEventListener("input", aplicarFiltros);
    ID("limpiar").addEventListener("click", () => {
        ID("form-filtros").reset();
        aplicarFiltros();
    });

    ID("vista-lista").addEventListener("click", () => cambiarVista("lista"));
    ID("vista-mapa").addEventListener("click", () => {
        cambiarVista("mapa");
        if (!estadoApp.resultados.length) ID("panel-mapa").hidden = true;
    });
    ID("mi-ubicacion").addEventListener("click", mostrarMiUbicacion);
    ID("cerrar-ficha").addEventListener("click", () => ID("ficha-club").close());
    ID("ficha-club").addEventListener("close", cerrarMiniMapa);
    ID("ficha-club").addEventListener("click", evento => {
        if (evento.target === ID("ficha-club")) ID("ficha-club").close();
    });

    document.addEventListener("click", evento => {
        const ficha = evento.target.closest("[data-ficha]");
        if (ficha) abrirFicha(ficha.dataset.ficha);
        const ubicar = evento.target.closest("[data-ubicar]");
        if (ubicar) {
            const punto = estadoApp.puntos.get(ubicar.dataset.ubicar);
            if (punto && estadoApp.mapa) {
                estadoApp.mapa.setView(punto.getLatLng(), 15);
                punto.openPopup();
            } else {
                const resultado = estadoApp.resultados.find(r => r.club.id === ubicar.dataset.ubicar);
                if (resultado) window.open(urlMapa(resultado.club), "_blank", "noopener,noreferrer");
            }
        }
    });

    // Si todavía no existe un escudo, conservar iniciales sin deformar la tarjeta.
    document.addEventListener("error", evento => {
        const imagen = evento.target;
        if (imagen instanceof HTMLImageElement && imagen.parentElement?.classList.contains("escudo")) {
            imagen.parentElement.textContent = imagen.parentElement.dataset.iniciales;
        }
    }, true);
}

async function iniciar() {
    prepararLogo();
    vincularEventos();
    try {
        const respuesta = await fetch("aspirantes-datos.json");
        if (!respuesta.ok) throw new Error("JSON no disponible");
        const datos = await respuesta.json();
        if (!Array.isArray(datos.clubes)) throw new Error("Formato de datos incorrecto");
        estadoApp.datos = datos;
        ID("total-clubes").textContent = datos.clubes.length;
        ID("total-abiertos").textContent =
            datos.clubes.filter(c => c.categorias.some(r => r.estado === "Abierto")).length;
        ID("fecha-datos").textContent = "Datos generados: " + datos.generado.split("-").reverse().join("/");
        cargarSelectores(datos);
        // El mapa es la vista inicial. Una vista explícita de un enlace o
        // una preferencia elegida en esta versión tiene prioridad.
        const vista = vistaInicial(new URLSearchParams(location.search).get("vista"), vistaGuardada());
        aplicarFiltros();
        cambiarVista(vista, false);
    } catch (error) {
        console.error(error);
        ID("resumen-resultados").textContent = "No se pudieron cargar los datos. Probá abrir la web desde un servidor local o GitHub Pages.";
    }
}

if (typeof document !== "undefined") iniciar();

// Exportaciones para pruebas de la lógica sin navegador.
if (typeof module !== "undefined") module.exports = {
    evaluarCategoria, buscarClubes, estadoResultado, estadoCategoria, colorPunto, normalizarSexo, vistaInicial, contactosInstagram, datosEdad, rutaEscudo, codigoClub
};
