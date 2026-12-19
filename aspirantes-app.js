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
    cargandoMapa: null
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

function escudo(club) {
    const ruta = urlSegura(club.escudo);
    return `<span class="escudo" data-iniciales="${escapar(iniciales(club.nombre))}">
        ${ruta ? `<img loading="lazy" src="${escapar(ruta)}" alt="">` : escapar(iniciales(club.nombre))}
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

function evaluarCategoria(categoria, filtros, temporada) {
    if (filtros.estado === "abiertos" && categoria.estado !== "Abierto") return null;
    if (filtros.estado === "pendientes" &&
        !["Por confirmar", "Sin información"].includes(categoria.estado)) return null;

    let elegibilidadPendiente = false;

    if (filtros.sexo) {
        const rama = filtros.sexo === "Mujer" ? "Femenina" : "Masculina";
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
        return { clase: "neutro", texto: "Llamado cerrado", prioridad: 3 };
    }
    return { clase: "neutro", texto: "Sin información", prioridad: 4 };
}

function buscarClubes(datos, filtros) {
    const consulta = normalizar(filtros.buscar).trim();

    return datos.clubes
        .filter(club => {
            const texto = normalizar([club.nombre, club.barrio, club.direccion, club.departamento]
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
            || (filtros.estado === "todos" && !filtros.sexo && !filtros.anio))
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
    return { clase: "neutro", texto: categoria.estado };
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
    if (sexo === "Mujer") {
        return [{ url: club.instagram_femenino || club.instagram, nombre: "Instagram" }];
    }
    if (sexo === "Varón") return [{ url: club.instagram, nombre: "Instagram" }];
    const contactos = [{ url: club.instagram, nombre: "Instagram" }];
    if (tieneFemenino && club.instagram_femenino && club.instagram_femenino !== club.instagram) {
        contactos.push({ url: club.instagram_femenino, nombre: "Instagram Fem" });
    }
    return contactos;
}

function botonesContacto(resultado, ampliado = false) {
    const { club, coincidencias } = resultado;
    const sexo = estadoApp.filtros.sexo;
    const tieneFemenino = coincidencias.some(r => r.categoria.rama === "Femenina");

    const categoriaTelefono = coincidencias.flatMap(r => [
        r.categoria.whatsapp1, r.categoria.whatsapp2
    ]).find(Boolean);

    const telefono = sexo === "Mujer"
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
        { titulo: "Otros clubes", prioridades: [3, 4] }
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
    ID("ficha-contenido").innerHTML = `
        ${club.direccion ? `<p><strong>Dirección:</strong> ${escapar(club.direccion)}</p>` : ""}
        <div class="tarjeta-acciones">${botonesContacto(resultado, true)}</div>
        <h3>Categorías de esta búsqueda</h3>
        ${coincidencias.length
            ? coincidencias.map(r => fichaRegistro(r, club)).join("")
            : "<p>Sin información de convocatorias para estos filtros.</p>"}
    `;
    ID("ficha-club").showModal();
}

/* 4. Mapa. Leaflet se carga únicamente al abrir la vista. */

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
        elemento.onload = () => { clearTimeout(temporizador); resolve(); };
        elemento.onerror = () => {
            clearTimeout(temporizador);
            elemento.remove();
            reject(new Error("No se pudo cargar " + url));
        };
        document.head.appendChild(elemento);
    });
}

async function iniciarMapa() {
    if (estadoApp.mapa) return;

    if (!estadoApp.cargandoMapa) {
        estadoApp.cargandoMapa = (async () => {
            if (!window.L) {
                await cargarRecurso("css", "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
                    "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=");
                await cargarRecurso("js", "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
                    "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=");
            }
            const L = window.L;
            const mapa = L.map("mapa", { scrollWheelZoom: false }).setView([-34.9, -56.16], 11);
            const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
                maxZoom: 19,
                attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            }).addTo(mapa);
            tiles.on("tileerror", () => avisoMapa("No se pudo cargar parte de la cartografía. Podés usar los enlaces de ubicación de los clubes."));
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

function avisoMapa(texto) {
    ID("aviso-mapa").textContent = texto;
    ID("aviso-mapa").hidden = !texto;
}

function renderizarListaMapa() {
    ID("lista-mapa").innerHTML = estadoApp.resultados.map(({club, estado}) => `
        <article class="mapa-item">
            <h4>${escapar(club.nombre)}</h4>
            <span class="ubicacion">${escapar(ubicarTexto(club))}</span>
            ${etiquetaEstado(estado)}
            <div class="mapa-item-acciones">
                ${coordenadasValidas(club) ? `<button type="button" class="accion" data-ubicar="${escapar(club.id)}">Ubicar</button>` : ""}
                <button type="button" class="accion" data-ficha="${escapar(club.id)}">Ver ficha</button>
                ${enlace(urlMapa(club), "GPS")}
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
            const color = estado.clase === "abierto" ? "#c43636"
                : estado.clase === "consulta" ? "#bd852a" : "#676b74";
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

function cambiarVista(vista) {
    estadoApp.vista = vista;
    const mapa = vista === "mapa";
    ID("vista-lista").classList.toggle("activa", !mapa);
    ID("vista-mapa").classList.toggle("activa", mapa);
    ID("vista-lista").setAttribute("aria-pressed", String(!mapa));
    ID("vista-mapa").setAttribute("aria-pressed", String(mapa));
    ID("lista-clubes").hidden = mapa;
    ID("panel-mapa").hidden = !mapa;
    if (mapa) renderizarMapa();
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

    const parametros = new URLSearchParams();
    for (const [campo, valor] of Object.entries(estadoApp.filtros)) {
        if (valor && !(campo === "estado" && valor === "abiertos")) parametros.set(campo, valor);
    }
    if (estadoApp.vista === "mapa") parametros.set("vista", "mapa");
    const consulta = parametros.toString();
    history.replaceState(null, "", location.pathname + (consulta ? "?" + consulta : ""));
}

function cargarSelectores(datos) {
    for (let anio = datos.temporada - 4; anio >= datos.temporada - 21; anio--) {
        ID("anio").add(new Option(anio, anio));
    }
    const departamentos = [...new Set(datos.clubes.map(c => c.departamento).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "es"));
    for (const departamento of departamentos) {
        ID("departamento").add(new Option(departamento, departamento));
    }
    const parametros = new URLSearchParams(location.search);
    for (const id of ["sexo", "anio", "buscar", "departamento", "estado"]) {
        const valor = parametros.get(id);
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
    const cargar = () => { logo.hidden = false; texto.hidden = true; };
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
    ID("cerrar-ficha").addEventListener("click", () => ID("ficha-club").close());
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
        const vista = new URLSearchParams(location.search).get("vista");
        aplicarFiltros();
        if (vista === "mapa") cambiarVista("mapa");
    } catch (error) {
        console.error(error);
        ID("resumen-resultados").textContent = "No se pudieron cargar los datos. Probá abrir la web desde un servidor local o GitHub Pages.";
    }
}

if (typeof document !== "undefined") iniciar();

// Exportaciones para pruebas de la lógica sin navegador.
if (typeof module !== "undefined") module.exports = {
    evaluarCategoria, buscarClubes, estadoResultado, contactosInstagram, datosEdad
};
 
