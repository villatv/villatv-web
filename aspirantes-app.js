document.addEventListener('DOMContentLoaded', () => {
    const listaEl = document.getElementById('lista-aspirantes');
    const contadorEl = document.getElementById('contador-resultados');
    const filtroAnio = document.getElementById('filtro-anio');
    const filtroRama = document.getElementById('filtro-rama');
    const filtroClub = document.getElementById('filtro-club');
    const btnLimpiar = document.getElementById('btn-limpiar');

    let datos = [];

    // Cargar JSON
    fetch('aspirantes-datos.json')
        .then(res => {
            if (!res.ok) throw new Error('No se pudo cargar aspirantes-datos.json');
            return res.json();
        })
        .then(json => {
            datos = json;
            poblarFiltros(datos);
            renderizar();
        })
        .catch(err => {
            console.error(err);
            contadorEl.textContent = 'Error al cargar los datos.';
            listaEl.innerHTML = '<div class="sin-resultados">No se pudieron cargar las convocatorias en este momento.</div>';
        });

    function poblarFiltros(items) {
        // Años de 2020 a 2007
        for (let anio = 2020; anio >= 2007; anio--) {
            const opt = document.createElement('option');
            opt.value = anio;
            opt.textContent = anio;
            filtroAnio.appendChild(opt);
        }

        // Clubes únicos ordenados alfabéticamente
        const clubesUnicos = [...new Set(items.map(i => i.club))].sort((a, b) => a.localeCompare(b, 'es'));
        clubesUnicos.forEach(club => {
            const opt = document.createElement('option');
            opt.value = club;
            opt.textContent = club;
            filtroClub.appendChild(opt);
        });
    }

    function coincideAnio(item, anioSeleccionado) {
        if (!anioSeleccionado) return true;
        const anioNum = parseInt(anioSeleccionado, 10);

        // Revisa si alguna categoría incluye exactamente ese año
        return item.categorias.some(cat => Array.isArray(cat.anios) && cat.anios.includes(anioNum));
    }

    function coincideRama(item, ramaSeleccionada) {
        if (!ramaSeleccionada) return true;
        if (item.rama === 'Ambos') return true;
        return item.rama === ramaSeleccionada;
    }

    function coincideClub(item, clubSeleccionado) {
        if (!clubSeleccionado) return true;
        return item.club === clubSeleccionado;
    }

    function formatearAnios(anios) {
        if (!anios || anios.length === 0) return '';
        if (anios.length === 1) return ` (${anios[0]})`;
        return ` (${anios[0]}–${anios[anios.length - 1]})`;
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function renderizar() {
        const anioVal = filtroAnio.value;
        const ramaVal = filtroRama.value;
        const clubVal = filtroClub.value;

        const filtrados = datos.filter(item =>
            coincideAnio(item, anioVal) &&
            coincideRama(item, ramaVal) &&
            coincideClub(item, clubVal)
        );

        const total = filtrados.length;
        contadorEl.textContent = total === 1
            ? 'Mostrando 1 convocatoria'
            : `Mostrando ${total} convocatorias`;

        if (total === 0) {
            listaEl.innerHTML = '<div class="sin-resultados">No hay convocatorias que coincidan con esos filtros. Probá limpiar los filtros.</div>';
            return;
        }

        const anioNum = anioVal ? parseInt(anioVal, 10) : null;

        listaEl.innerHTML = filtrados.map(item => {
            const ramaClase = item.rama === 'Femenino'
                ? 'rama-femenino'
                : item.rama === 'Masculino'
                    ? 'rama-masculino'
                    : 'rama-ambos';

            const catsHtml = item.categorias.map(cat => {
                const esDestacada = anioNum && Array.isArray(cat.anios) && cat.anios.includes(anioNum);
                const rango = formatearAnios(cat.anios);
                return `<span class="cat-pill ${esDestacada ? 'destacada' : ''}"><strong>${escapeHtml(cat.nombre)}</strong>${escapeHtml(rango)}</span>`;
            }).join('');

            const horariosHtml = (item.horarios && item.horarios.length > 0)
                ? `<ul class="horarios-lista">${item.horarios.map(h => `<li>${escapeHtml(h)}</li>`).join('')}</ul>`
                : `<p class="dato-texto">Consultar días y horarios de prueba por contacto.</p>`;

            const direccionHtml = item.direccion
                ? `<p class="dato-texto"><a class="link-mapa" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.direccion + ' Montevideo Uruguay')}" target="_blank" rel="noopener">${escapeHtml(item.direccion)}</a></p>`
                : `<p class="dato-texto">A confirmar / en publicación del club</p>`;

            const notaHtml = item.nota
                ? `<div class="club-nota">${escapeHtml(item.nota)}</div>`
                : '';

            const botonesHtml = (item.contactos && item.contactos.length > 0)
                ? item.contactos.map(c => {
                    const textoWsp = encodeURIComponent(`Hola, vi el llamado a aspirantes en VillaTV para ${item.club} (${item.rama}) y quería consultar.`);
                    return `<a class="btn-card-wsap" href="https://wa.me/${c.telefono}?text=${textoWsp}" target="_blank" rel="noopener">WhatsApp ${escapeHtml(c.etiqueta)}: ${escapeHtml(c.mostrar)}</a>`;
                }).join('')
                : '';

            return `
                <article class="club-card">
                    <div>
                        <div class="club-header">
                            <h2 class="club-nombre">${escapeHtml(item.club)}</h2>
                            <span class="badge-rama ${ramaClase}">${escapeHtml(item.rama)}</span>
                        </div>

                        <div class="club-seccion">
                            <span class="club-etiqueta">Categorías / Generaciones</span>
                            <div class="categorias-lista">${catsHtml}</div>
                        </div>

                        <div class="club-seccion">
                            <span class="club-etiqueta">Horarios / Pruebas</span>
                            ${horariosHtml}
                        </div>

                        <div class="club-seccion">
                            <span class="club-etiqueta">Lugar / Dirección</span>
                            ${direccionHtml}
                        </div>
                    </div>

                    <div>
                        ${notaHtml}
                        <div class="club-acciones">${botonesHtml}</div>
                    </div>
                </article>
            `;
        }).join('');
    }

    filtroAnio.addEventListener('change', renderizar);
    filtroRama.addEventListener('change', renderizar);
    filtroClub.addEventListener('change', renderizar);

    btnLimpiar.addEventListener('click', () => {
        filtroAnio.value = '';
        filtroRama.value = '';
        filtroClub.value = '';
        renderizar();
    });
});
