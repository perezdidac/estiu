// ============================================================================
// LRU OFFSCREEN STATIC WORLD CHUNK CACHE (6x6 tiles = 720x720px per chunk)
// Bakes static Layers 1-4 (ground, parks turf, Building.drawLot, roads, lane
// markings, curbs, concrete joints, manholes, parking stalls, potholes, and
// asphalt street-name stencils) into reusable offscreen <canvas> tiles so
// Game.loop() blits the entire static city in ~9-24 drawImage() calls at 60 FPS
// even when zoomed all the way out!
// ============================================================================

const ChunkCache = {
    CHUNK_TILES: 6,
    MAX_CHUNKS: 48,
    cache: new Map(),
    pool: [],
    rainState: null,
    mapGenId: -1,
    _supported: null,

    isSupported() {
        if (this._supported !== null) return this._supported;
        try {
            if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
                this._supported = false;
                return false;
            }
            const c1 = document.createElement('canvas');
            const c2 = document.createElement('canvas');
            // Guard against headless test mocks that return a shared singleton mockCanvas
            if (!c1 || !c2 || c1 === c2) {
                this._supported = false;
                return false;
            }
            c1.width = 4;
            c1.height = 4;
            const ctx1 = c1.getContext && c1.getContext('2d');
            this._supported = Boolean(ctx1 && typeof ctx1.drawImage === 'function');
        } catch (e) {
            this._supported = false;
        }
        return this._supported;
    },

    invalidate(mapGenId) {
        if (typeof mapGenId === 'number') this.mapGenId = mapGenId;
        for (const entry of this.cache.values()) {
            if (entry && entry.canvas && this.pool.length < this.MAX_CHUNKS) {
                this.pool.push(entry.canvas);
            }
        }
        this.cache.clear();
    },

    _acquireCanvas(pxSize) {
        let canvas = this.pool.pop();
        if (!canvas) {
            canvas = document.createElement('canvas');
        }
        if (canvas.width !== pxSize || canvas.height !== pxSize) {
            canvas.width = pxSize;
            canvas.height = pxSize;
        }
        return canvas;
    },

    _collectIntersectionsForRange(game, r0, r1, c0, c1) {
        const list = [];
        if (game.intersectionGrid && game.intersectionGrid.length > 0) {
            game._chunkInterStamp = ((game._chunkInterStamp || 0) + 1) & 0x7fffffff;
            const stamp = game._chunkInterStamp;
            const ir0 = Math.max(0, r0 - 1);
            const ir1 = Math.min(MAP_H - 1, r1 + 1);
            const ic0 = Math.max(0, c0 - 1);
            const ic1 = Math.min(MAP_W - 1, c1 + 1);
            for (let r = ir0; r <= ir1; r++) {
                const iRow = game.intersectionGrid[r];
                if (!iRow) continue;
                for (let c = ic0; c <= ic1; c++) {
                    const cell = iRow[c];
                    if (cell && cell.length > 0) {
                        for (let k = 0; k < cell.length; k++) {
                            const inter = cell[k];
                            if (inter._chunkStamp !== stamp) {
                                inter._chunkStamp = stamp;
                                list.push(inter);
                            }
                        }
                    }
                }
            }
        }
        return list;
    },

    /**
     * Renders all static ground, lot, road, lane-marking, surface-detail,
     * parking-stall, pothole, and street-stencil layers into `ctx` for the
     * given tile window and camera offset (cx, cy).
     * Shared by both offscreen chunk baking (at full lod=0 detail) and the
     * direct fallback path.
     */
    renderStaticWorldToCtx(game, ctx, cx, cy, startR, endR, startC, endC, vMinX, vMaxX, vMinY, vMaxY, visibleIntersections, diagRoads, lod) {
        const isRainy = Boolean(game.isRainy);

        // =====================================================================
        // LAYER 1: BASE GROUND, SALMON BAY WATER, BEACH, PARKS & HILLSHADING
        // =====================================================================
        for (let r = startR; r <= endR; r++) {
            const mapRow = game.map[r];
            if (!mapRow) continue;
            const waterRow = game.waterGrid && game.waterGrid[r];
            const beachRow = game.beachGrid && game.beachGrid[r];
            const parkRow = game.parkGrid && game.parkGrid[r];
            const bldRow = game.buildingGrid && game.buildingGrid[r];
            const elevRow = game.elevationGrid && game.elevationGrid[r];
            const slopeRow = game.slopeGrid && game.slopeGrid[r];

            for (let c = startC; c <= endC; c++) {
                const x = c * TILE_SIZE - cx;
                const y = r * TILE_SIZE - cy;

                if (waterRow && waterRow[c]) {
                    // Puget Sound, Shilshole Bay & Salmon Bay Water Base
                    ctx.fillStyle = isRainy ? '#1a365d' : '#2b6cb0';
                    ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

                    // Shilshole Bay Marina Floating Wooden Docks & Finger Piers (along Seaview Ave NW)
                    if (c === 4 && r >= 40 && r <= 76 && r % 2 === 0) {
                        ctx.fillStyle = '#8b6f4e';
                        ctx.fillRect(x + 8, y + 52, TILE_SIZE - 8, 12);
                        ctx.fillStyle = '#a0825e';
                        ctx.fillRect(x + 10, y + 54, TILE_SIZE - 10, 8);
                        for (let s = 22; s < TILE_SIZE - 16; s += 34) {
                            ctx.fillStyle = '#8b6f4e';
                            ctx.fillRect(x + s, y + 24, 6, 28);
                            ctx.fillRect(x + s, y + 64, 6, 28);
                        }
                    } else if (c === 1 && r >= 38 && r <= 78) {
                        // Shilshole Bay Marina Rock Breakwater Wall
                        ctx.fillStyle = '#64748b';
                        ctx.fillRect(x + 44, y, 22, TILE_SIZE);
                        ctx.fillStyle = '#94a3b8';
                        ctx.fillRect(x + 48, y + 4, 14, TILE_SIZE - 8);
                    }
                } else if (beachRow && beachRow[c]) {
                    // Golden Gardens Sandy Beach, Volleyball Courts, Bathhouse & Driftwood
                    ctx.fillStyle = isRainy ? '#b8a074' : '#e6ca96';
                    ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
                    if (c === 5 && r === 22) {
                        ctx.fillStyle = '#9b2c2c';
                        ctx.fillRect(x + 18, y + 22, 84, 48);
                        ctx.strokeStyle = '#e2e8f0';
                        ctx.lineWidth = 2;
                        ctx.strokeRect(x + 18, y + 22, 84, 48);
                    } else if (c === 5 && (r === 24 || r === 26)) {
                        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
                        ctx.lineWidth = 1.8;
                        ctx.strokeRect(x + 22, y + 18, 76, 84);
                        ctx.strokeStyle = '#1e293b';
                        ctx.lineWidth = 2.5;
                        ctx.beginPath();
                        ctx.moveTo(x + 20, y + 60);
                        ctx.lineTo(x + 98, y + 60);
                        ctx.stroke();
                    } else {
                        if ((r + c) % 2 === 0) {
                            ctx.strokeStyle = '#8c7355';
                            ctx.lineWidth = 5;
                            ctx.lineCap = 'round';
                            ctx.beginPath();
                            ctx.moveTo(x + 30, y + 25);
                            ctx.lineTo(x + 68, y + 48);
                            ctx.stroke();
                        }
                        if ((r * 3 + c) % 5 === 0) {
                            ctx.fillStyle = '#4a5568';
                            ctx.beginPath();
                            ctx.arc(x + 64, y + 78, 8, 0, Math.PI * 2);
                            ctx.fill();
                        }
                    }
                } else if (parkRow && parkRow[c]) {
                    // Seamless Ballard Park Lawn & Outer Perimeter Sidewalk
                    const pk = parkRow[c];
                    const isCemetery = pk.name === 'CROWN HILL CEMETERY';
                    const isEvenStripe = ((r + c) & 1) === 0;
                    if (isCemetery) {
                        ctx.fillStyle = isRainy
                            ? (isEvenStripe ? '#1e4631' : '#234e38')
                            : (isEvenStripe ? '#276749' : '#2f855a');
                    } else {
                        ctx.fillStyle = isRainy
                            ? (isEvenStripe ? '#22543d' : '#276749')
                            : (isEvenStripe ? '#2f855a' : '#38a169');
                    }
                    ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

                    const sideCol = isRainy ? '#a0aec0' : '#cbd5e0';
                    ctx.fillStyle = sideCol;
                    if (!game.parkGrid[r - 1] || game.parkGrid[r - 1][c] !== pk) ctx.fillRect(x, y, TILE_SIZE, 6);
                    if (!game.parkGrid[r + 1] || game.parkGrid[r + 1][c] !== pk) ctx.fillRect(x, y + TILE_SIZE - 6, TILE_SIZE, 6);
                    if (parkRow[c - 1] !== pk) ctx.fillRect(x, y, 6, TILE_SIZE);
                    if (parkRow[c + 1] !== pk) ctx.fillRect(x + TILE_SIZE - 6, y, 6, TILE_SIZE);
                } else {
                    const t = mapRow[c];
                    const hasBld = bldRow && bldRow[c];
                    const vRoad = game.getVertRoadAt(c, r);
                    const hRoad = game.getHorizRoadAt(c, r);
                    const noSidewalkRoad =
                        (t === 1 && vRoad && vRoad.hasSidewalk === false) ||
                        (t === 2 && hRoad && hRoad.hasSidewalk === false) ||
                        (t === 3 && ((vRoad && vRoad.hasSidewalk === false) || (hRoad && hRoad.hasSidewalk === false)));
                    if (t === 8 || t === 9 || (t === 0 && !hasBld) || noSidewalkRoad) {
                        ctx.fillStyle = isRainy ? '#224d38' : '#348052';
                        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
                    } else {
                        ctx.fillStyle = isRainy ? '#a0aec0' : '#cbd5e0';
                        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
                    }
                }

                // 2.5D Terrain Hillshading & Topographic Contour Lines (every 20m)
                if (lod < 2 && !(waterRow && waterRow[c]) && elevRow) {
                    const el = elevRow[c] || 0;
                    const sv = slopeRow ? slopeRow[c] : null;
                    if (sv && sv.slope > 0.03) {
                        const sunDot = sv.gx * 0.72 + sv.gy * 0.68;
                        if (sunDot < -0.02) {
                            ctx.fillStyle = `rgba(15, 23, 42, ${Math.min(0.18, Math.abs(sunDot) * 1.1).toFixed(3)})`;
                            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
                        } else if (sunDot > 0.02) {
                            ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.11, sunDot * 0.85).toFixed(3)})`;
                            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
                        }
                    }
                    if (lod === 0 && r > 0 && c > 0) {
                        const band = Math.floor(el / 20);
                        const bandL = Math.floor((elevRow[c - 1] || 0) / 20);
                        const bandU = Math.floor(((game.elevationGrid[r - 1] && game.elevationGrid[r - 1][c]) || 0) / 20);
                        if (band > 0 && (band !== bandL || band !== bandU)) {
                            ctx.save();
                            ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
                            ctx.lineWidth = 1.2;
                            ctx.setLineDash([6, 4]);
                            ctx.beginPath();
                            if (band !== bandL) {
                                ctx.moveTo(x + 2, y);
                                ctx.lineTo(x + 2, y + TILE_SIZE);
                            }
                            if (band !== bandU) {
                                ctx.moveTo(x, y + 2);
                                ctx.lineTo(x + TILE_SIZE, y + 2);
                            }
                            ctx.stroke();
                            if ((r + c) % 7 === 0) {
                                ctx.fillStyle = 'rgba(226, 232, 240, 0.38)';
                                ctx.font = 'bold 7px "Inter", sans-serif';
                                ctx.fillText(`${Math.round(band * 20 * 3.28084 / 10) * 10} FT`, x + 18, y + 12);
                            }
                            ctx.restore();
                        }
                    }
                }
            }
        }

        // Ground-level parcel lots (lawns, fenced backyards, decks, alleys, walkways) at z = 0
        game._lotDrawStamp = ((game._lotDrawStamp || 0) + 1) & 0x7fffffff;
        const lotStamp = game._lotDrawStamp;
        for (let r = startR; r <= endR; r++) {
            const bRow = game.buildingGrid[r];
            if (!bRow) continue;
            for (let c = startC; c <= endC; c++) {
                const b = bRow[c];
                if (b && b._lotStamp !== lotStamp && b.drawLot) {
                    b._lotStamp = lotStamp;
                    b.drawLot(ctx, cx, cy);
                }
            }
        }

        // =====================================================================
        // LAYER 2: DIAGONAL ROADS, LOCAL/COLLECTOR STREETS & WIDE ARTERIALS
        // =====================================================================
        ctx.lineCap = 'round';
        for (let i = 0; i < diagRoads.length; i++) {
            const r = diagRoads[i];
            if (r.hasSidewalk === false) continue;
            const roadW = (r.type === 9) ? 156 : (r.isCollector ? 122 : 96);
            ctx.strokeStyle = isRainy ? '#a0aec0' : '#cbd5e0';
            ctx.lineWidth = roadW + 20;
            ctx.beginPath();
            ctx.moveTo(r.x1 * TILE_SIZE + TILE_SIZE / 2 - cx, r.y1 * TILE_SIZE + TILE_SIZE / 2 - cy);
            ctx.lineTo(r.x2 * TILE_SIZE + TILE_SIZE / 2 - cx, r.y2 * TILE_SIZE + TILE_SIZE / 2 - cy);
            ctx.stroke();
        }
        for (let i = 0; i < diagRoads.length; i++) {
            const r = diagRoads[i];
            const roadW = (r.type === 9) ? 156 : (r.isCollector ? 122 : 96);
            ctx.strokeStyle = (r.hasSidewalk === false)
                ? (isRainy ? '#94a3b8' : '#cbd5e1')
                : (isRainy ? '#4a5568' : '#718096');
            ctx.lineWidth = (r.hasSidewalk === false) ? (roadW + 5) : (roadW + 4);
            ctx.beginPath();
            ctx.moveTo(r.x1 * TILE_SIZE + TILE_SIZE / 2 - cx, r.y1 * TILE_SIZE + TILE_SIZE / 2 - cy);
            ctx.lineTo(r.x2 * TILE_SIZE + TILE_SIZE / 2 - cx, r.y2 * TILE_SIZE + TILE_SIZE / 2 - cy);
            ctx.stroke();
        }
        for (let i = 0; i < diagRoads.length; i++) {
            const r = diagRoads[i];
            const isArtDiag = (r.type === 9);
            const roadW = isArtDiag ? 156 : (r.isCollector ? 122 : 96);
            if (r.surface === 'concrete') {
                ctx.strokeStyle = isRainy ? '#354152' : '#525e70';
            } else {
                ctx.strokeStyle = isArtDiag
                    ? (isRainy ? '#283140' : '#434e61')
                    : (isRainy ? '#2d3748' : '#4a5568');
            }
            ctx.lineWidth = roadW;
            ctx.beginPath();
            ctx.moveTo(r.x1 * TILE_SIZE + TILE_SIZE / 2 - cx, r.y1 * TILE_SIZE + TILE_SIZE / 2 - cy);
            ctx.lineTo(r.x2 * TILE_SIZE + TILE_SIZE / 2 - cx, r.y2 * TILE_SIZE + TILE_SIZE / 2 - cy);
            ctx.stroke();

            if (r.hasBurkeGilman) {
                const x1_w = r.x1 * TILE_SIZE + TILE_SIZE / 2 - cx;
                const y1_w = r.y1 * TILE_SIZE + TILE_SIZE / 2 - cy;
                const x2_w = r.x2 * TILE_SIZE + TILE_SIZE / 2 - cx;
                const y2_w = r.y2 * TILE_SIZE + TILE_SIZE / 2 - cy;
                const dx = x2_w - x1_w, dy = y2_w - y1_w;
                const len = Math.hypot(dx, dy) || 1;
                const ux = dx / len, uy = dy / len;
                const nx = -uy, ny = ux;

                ctx.strokeStyle = isRainy ? '#1e293b' : '#334155';
                ctx.lineWidth = 14;
                ctx.beginPath();
                ctx.moveTo(x1_w + nx * 76, y1_w + ny * 76);
                ctx.lineTo(x2_w + nx * 76, y2_w + ny * 76);
                ctx.stroke();

                ctx.save();
                ctx.strokeStyle = '#eab308';
                ctx.lineWidth = 1.2;
                ctx.setLineDash([8, 8]);
                ctx.beginPath();
                ctx.moveTo(x1_w + nx * 76, y1_w + ny * 76);
                ctx.lineTo(x2_w + nx * 76, y2_w + ny * 76);
                ctx.stroke();
                ctx.restore();

                ctx.strokeStyle = '#475569';
                ctx.lineWidth = 1.4;
                for (const rOff of [51, 57]) {
                    ctx.beginPath();
                    ctx.moveTo(x1_w + nx * rOff, y1_w + ny * rOff);
                    ctx.lineTo(x2_w + nx * rOff, y2_w + ny * rOff);
                    ctx.stroke();
                }
            }
        }

        // Pass 2B: Major Collector Streets & Local Residential Streets
        for (let r = startR; r <= endR; r++) {
            const mapRow = game.map[r];
            if (!mapRow) continue;
            for (let c = startC; c <= endC; c++) {
                const tile = mapRow[c];
                const x = c * TILE_SIZE - cx;
                const y = r * TILE_SIZE - cy;

                if (tile === 1) {
                    const vRoad = game.getVertRoadAt(c, r);
                    const isWide = Boolean(vRoad && (vRoad.isBoulevard || vRoad.isCollector));
                    const noSidewalk = Boolean(vRoad && vRoad.hasSidewalk === false);
                    const isConcrete = Boolean(vRoad && vRoad.surface === 'concrete');
                    const curbInset = isWide ? 4 : 14;
                    if (noSidewalk) {
                        ctx.fillStyle = isRainy ? '#94a3b8' : '#cbd5e1';
                        ctx.fillRect(x + curbInset - 2.5, y, 2.5, TILE_SIZE);
                        ctx.fillRect(x + TILE_SIZE - curbInset, y, 2.5, TILE_SIZE);
                    } else if (!isWide) {
                        ctx.fillStyle = isRainy ? '#22543d' : '#2f855a';
                        ctx.fillRect(x + 2, y, curbInset - 3, TILE_SIZE);
                        ctx.fillRect(x + TILE_SIZE - curbInset + 1, y, curbInset - 3, TILE_SIZE);
                    }
                    ctx.fillStyle = isConcrete
                        ? (isRainy ? '#354152' : '#525e70')
                        : (isRainy ? '#2d3748' : '#4a5568');
                    ctx.fillRect(x + curbInset, y, TILE_SIZE - curbInset * 2, TILE_SIZE);
                } else if (tile === 2) {
                    const hRoad = game.getHorizRoadAt(c, r);
                    const isWide = Boolean(hRoad && hRoad.isCollector);
                    const noSidewalk = Boolean(hRoad && hRoad.hasSidewalk === false);
                    const isConcrete = Boolean(hRoad && hRoad.surface === 'concrete');
                    const curbInset = isWide ? 4 : 14;
                    if (noSidewalk) {
                        ctx.fillStyle = isRainy ? '#94a3b8' : '#cbd5e1';
                        ctx.fillRect(x, y + curbInset - 2.5, TILE_SIZE, 2.5);
                        ctx.fillRect(x, y + TILE_SIZE - curbInset, TILE_SIZE, 2.5);
                    } else if (!isWide) {
                        ctx.fillStyle = isRainy ? '#22543d' : '#2f855a';
                        ctx.fillRect(x, y + 2, TILE_SIZE, curbInset - 3);
                        ctx.fillRect(x, y + TILE_SIZE - curbInset + 1, TILE_SIZE, curbInset - 3);
                    }
                    ctx.fillStyle = isConcrete
                        ? (isRainy ? '#354152' : '#525e70')
                        : (isRainy ? '#2d3748' : '#4a5568');
                    ctx.fillRect(x, y + curbInset, TILE_SIZE, TILE_SIZE - curbInset * 2);
                } else if (tile === 3) {
                    const vRoad = game.getVertRoadAt(c, r);
                    const hRoad = game.getHorizRoadAt(c, r);
                    const vWide = Boolean(vRoad && (vRoad.isBoulevard || vRoad.isCollector));
                    const hWide = Boolean(hRoad && hRoad.isCollector);
                    const isConcrete = Boolean((vRoad && vRoad.surface === 'concrete') || (hRoad && hRoad.surface === 'concrete'));
                    const pad = (vWide || hWide) ? 4 : 13;
                    ctx.fillStyle = isConcrete
                        ? (isRainy ? '#354152' : '#525e70')
                        : (isRainy ? '#2d3748' : '#4a5568');
                    ctx.fillRect(x + pad, y + pad, TILE_SIZE - pad * 2, TILE_SIZE - pad * 2);
                }
            }
        }

        // Pass 2C: Wide Major Arterials
        for (let r = startR; r <= endR; r++) {
            const mapRow = game.map[r];
            if (!mapRow) continue;
            for (let c = startC; c <= endC; c++) {
                const tile = mapRow[c];
                if (tile !== 6 && tile !== 7 && tile !== 3) continue;
                const x = c * TILE_SIZE - cx;
                const y = r * TILE_SIZE - cy;
                const vRoad = game.getVertRoadAt(c, r);
                const hRoad = game.getHorizRoadAt(c, r);
                const isVertArt = (tile === 6) || (tile === 3 && vRoad?.type === 6);
                const isHorizArt = (tile === 7) || (tile === 3 && hRoad?.type === 7);

                if (isVertArt) {
                    const vLanes = (vRoad && vRoad.lanes) || 4;
                    const noSidewalk = Boolean(vRoad && vRoad.hasSidewalk === false);
                    ctx.fillStyle = isRainy ? '#a0aec0' : '#cbd5e0';
                    ctx.fillRect(x - 26, y, TILE_SIZE + 52, TILE_SIZE);
                    if (vLanes <= 2 && !noSidewalk) {
                        ctx.fillStyle = isRainy ? '#22543d' : '#2f855a';
                        ctx.fillRect(x - 16, y, 16, TILE_SIZE);
                        ctx.fillRect(x + TILE_SIZE, y, 16, TILE_SIZE);
                    }
                    const isConc = Boolean(vRoad && vRoad.surface === 'concrete');
                    ctx.fillStyle = isConc
                        ? (isRainy ? '#333f52' : '#4e5b6e')
                        : (isRainy ? '#283140' : '#434e61');
                    const roadPad = vLanes >= 4 ? -18 : (vLanes === 3 ? -14 : 2);
                    ctx.fillRect(x + roadPad, y, TILE_SIZE - roadPad * 2, TILE_SIZE);
                    if (vRoad && vRoad.hasBusLane) {
                        ctx.fillStyle = 'rgba(185, 28, 28, 0.34)';
                        ctx.fillRect(x - 4, y, 20, TILE_SIZE);
                        ctx.fillRect(x + TILE_SIZE - 16, y, 20, TILE_SIZE);
                    }
                    if (vLanes >= 4) {
                        ctx.fillStyle = 'rgba(72, 187, 120, 0.35)';
                        ctx.fillRect(x - 16, y, 11, TILE_SIZE);
                        ctx.fillRect(x + TILE_SIZE + 5, y, 11, TILE_SIZE);
                    } else if (vLanes === 3) {
                        ctx.fillStyle = 'rgba(72, 187, 120, 0.35)';
                        ctx.fillRect(x + 7, y, 10, TILE_SIZE);
                        ctx.fillRect(x + TILE_SIZE - 17, y, 10, TILE_SIZE);
                    }
                }
                if (isHorizArt) {
                    const hLanes = (hRoad && hRoad.lanes) || 4;
                    ctx.fillStyle = isRainy ? '#a0aec0' : '#cbd5e0';
                    ctx.fillRect(x, y - 26, TILE_SIZE, TILE_SIZE + 52);
                    if (hLanes <= 2) {
                        ctx.fillStyle = isRainy ? '#22543d' : '#2f855a';
                        ctx.fillRect(x, y - 16, TILE_SIZE, 16);
                        ctx.fillRect(x, y + TILE_SIZE, TILE_SIZE, 16);
                    }
                    const isConc = Boolean(hRoad && hRoad.surface === 'concrete');
                    ctx.fillStyle = isConc
                        ? (isRainy ? '#333f52' : '#4e5b6e')
                        : (isRainy ? '#283140' : '#434e61');
                    const roadPad = hLanes >= 4 ? -18 : (hLanes === 3 ? -14 : 2);
                    ctx.fillRect(x, y + roadPad, TILE_SIZE, TILE_SIZE - roadPad * 2);
                    if (hRoad && hRoad.hasBusLane) {
                        ctx.fillStyle = 'rgba(185, 28, 28, 0.34)';
                        ctx.fillRect(x, y - 4, TILE_SIZE, 20);
                        ctx.fillRect(x, y + TILE_SIZE - 16, TILE_SIZE, 20);
                    }
                    if (hLanes >= 4) {
                        ctx.fillStyle = 'rgba(72, 187, 120, 0.35)';
                        ctx.fillRect(x, y - 16, TILE_SIZE, 11);
                        ctx.fillRect(x, y + TILE_SIZE + 5, TILE_SIZE, 11);
                    } else if (hLanes === 3) {
                        ctx.fillStyle = 'rgba(72, 187, 120, 0.35)';
                        ctx.fillRect(x, y + 7, TILE_SIZE, 10);
                        ctx.fillRect(x, y + TILE_SIZE - 17, TILE_SIZE, 10);
                    }
                }
            }
        }

        // Pass 2D: Smooth circular asphalt plazas at intersections + Seattle Neighborhood Traffic Circles
        for (let i = 0; i < visibleIntersections.length; i++) {
            const inter = visibleIntersections[i];
            const ix = inter.worldX - cx;
            const iy = inter.worldY - cy;
            if (ix > vMinX - 120 && ix < vMaxX + 120 && iy > vMinY - 120 && iy < vMaxY + 120) {
                const rad = inter.hasArterial ? 82 : (inter.hasDiagonal ? 62 : 48);
                ctx.fillStyle = inter.hasArterial
                    ? (isRainy ? '#283140' : '#434e61')
                    : (isRainy ? '#2d3748' : '#4a5568');
                ctx.beginPath();
                ctx.arc(ix, iy, rad, 0, Math.PI * 2);
                ctx.fill();

                if (inter.hasTrafficCircle) {
                    ctx.fillStyle = isRainy ? '#cbd5e0' : '#e2e8f0';
                    ctx.beginPath();
                    ctx.arc(ix, iy, 13, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = '#ecc94b';
                    ctx.lineWidth = 1.5;
                    ctx.stroke();

                    ctx.fillStyle = isRainy ? '#22543d' : '#38a169';
                    ctx.beginPath();
                    ctx.arc(ix, iy, 9.5, 0, Math.PI * 2);
                    ctx.fill();

                    ctx.fillStyle = '#143323';
                    ctx.beginPath();
                    ctx.arc(ix - 1, iy - 1, 5, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        }

        // =====================================================================
        // LAYER 3: ROAD CENTERLINES, MULTI-LANE DIVIDERS, BUS LANES & GREENWAYS
        // =====================================================================
        for (let r = startR; r <= endR; r++) {
            const mapRow = game.map[r];
            if (!mapRow) continue;
            for (let c = startC; c <= endC; c++) {
                const tile = mapRow[c];
                if (tile !== 1 && tile !== 2 && tile !== 6 && tile !== 7) continue;
                const x = c * TILE_SIZE - cx;
                const y = r * TILE_SIZE - cy;

                if (game._getTileInterFlags(c, r) & 1) continue;

                const midX = x + TILE_SIZE / 2;
                const midY = y + TILE_SIZE / 2;

                if (tile === 1) {
                    const vRoad = game.getVertRoadAt(c, r);
                    if (vRoad && vRoad.isBoulevard) {
                        ctx.fillStyle = isRainy ? '#94a3b8' : '#cbd5e0';
                        ctx.fillRect(midX - 10, y + 4, 20, TILE_SIZE - 8);
                        ctx.fillStyle = isRainy ? '#22543d' : '#2f855a';
                        ctx.fillRect(midX - 8, y + 6, 16, TILE_SIZE - 12);
                    } else if (vRoad && vRoad.isCollector) {
                        ctx.fillStyle = '#d69e2e';
                        ctx.fillRect(midX - 2, y, 1.8, TILE_SIZE);
                        ctx.fillRect(midX + 1.5, y, 1.8, TILE_SIZE);
                    }
                    if (vRoad && vRoad.isGreenway) {
                        if (r % 2 === 0) {
                            ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
                            ctx.fillRect(x + 22, midY - 8, TILE_SIZE - 44, 16);
                            ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
                            ctx.font = 'bold 8px sans-serif';
                            ctx.textAlign = 'center';
                            ctx.fillText('▲', midX - 16, midY + 3);
                            ctx.fillText('▼', midX + 16, midY + 3);
                        } else {
                            ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
                            ctx.font = 'bold 10px sans-serif';
                            ctx.textAlign = 'center';
                            ctx.fillText('⌃', midX - 14, midY - 12);
                            ctx.fillText('⌃', midX - 14, midY - 7);
                            ctx.fillText('∨', midX + 14, midY + 14);
                            ctx.fillText('∨', midX + 14, midY + 9);
                        }
                    }
                } else if (tile === 6) {
                    const vRoad = game.getVertRoadAt(c, r);
                    const vLanes = (vRoad && vRoad.lanes) || 4;
                    const hasMiddle = Boolean(vRoad ? vRoad.hasMiddleLane : true);

                    if (hasMiddle) {
                        const halfMid = (vLanes === 3) ? 13 : 15;
                        ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
                        ctx.fillRect(midX - halfMid, y, halfMid * 2, TILE_SIZE);

                        ctx.fillStyle = '#ecc94b';
                        ctx.fillRect(midX - halfMid, y, 2, TILE_SIZE);
                        ctx.fillRect(midX + halfMid - 2, y, 2, TILE_SIZE);
                        for (let k = 6; k < TILE_SIZE; k += 24) {
                            ctx.fillRect(midX - halfMid + 3.5, y + k, 1.8, 12);
                            ctx.fillRect(midX + halfMid - 5.3, y + k, 1.8, 12);
                        }

                        if (r % 2 === 0) {
                            ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
                            ctx.font = 'bold 11px sans-serif';
                            ctx.textAlign = 'center';
                            ctx.fillText('↰', midX - 2, y + 38);
                            ctx.fillText('↱', midX + 2, y + 84);
                        }
                    } else {
                        ctx.fillStyle = '#ecc94b';
                        ctx.fillRect(midX - 3, y, 2, TILE_SIZE);
                        ctx.fillRect(midX + 1, y, 2, TILE_SIZE);
                    }

                    if (vLanes >= 4) {
                        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
                        for (let k = 8; k < TILE_SIZE; k += 24) {
                            ctx.fillRect(midX - 44, y + k, 1.8, 12);
                            ctx.fillRect(midX + 42.2, y + k, 1.8, 12);
                        }
                        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
                        ctx.fillRect(x - 5, y, 1.2, TILE_SIZE);
                        ctx.fillRect(x + TILE_SIZE + 3.8, y, 1.2, TILE_SIZE);
                    } else if (vLanes === 3) {
                        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
                        ctx.fillRect(x + 17, y, 1.2, TILE_SIZE);
                        ctx.fillRect(x + TILE_SIZE - 18.2, y, 1.2, TILE_SIZE);
                    }
                    if (vRoad && vRoad.hasBusLane && r % 2 === 1) {
                        ctx.save();
                        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
                        ctx.font = 'bold 6.5px sans-serif';
                        ctx.textAlign = 'center';
                        ctx.fillText('BUS', x + 6, y + 48);
                        ctx.fillText('ONLY', x + 6, y + 57);
                        ctx.fillText('BUS', x + TILE_SIZE - 6, y + 68);
                        ctx.fillText('ONLY', x + TILE_SIZE - 6, y + 77);
                        ctx.restore();
                    }
                } else if (tile === 2) {
                    const hRoad = game.getHorizRoadAt(c, r);
                    if (hRoad && hRoad.isCollector) {
                        ctx.fillStyle = '#d69e2e';
                        ctx.fillRect(x, midY - 2, TILE_SIZE, 1.8);
                        ctx.fillRect(x, midY + 1.5, TILE_SIZE, 1.8);
                    }
                    if (hRoad && hRoad.isGreenway) {
                        if (c % 2 === 0) {
                            ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
                            ctx.fillRect(midX - 8, y + 22, 16, TILE_SIZE - 44);
                            ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
                            ctx.font = 'bold 8px sans-serif';
                            ctx.textAlign = 'center';
                            ctx.fillText('◀', midX, midY - 13);
                            ctx.fillText('▶', midX, midY + 18);
                        } else {
                            ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
                            ctx.font = 'bold 10px sans-serif';
                            ctx.textAlign = 'center';
                            ctx.fillText('«', midX - 10, midY - 12);
                            ctx.fillText('»', midX + 10, midY + 16);
                        }
                    }
                } else if (tile === 7) {
                    const hRoad = game.getHorizRoadAt(c, r);
                    const hLanes = (hRoad && hRoad.lanes) || 4;
                    const hasMiddle = Boolean(hRoad ? hRoad.hasMiddleLane : true);

                    if (hasMiddle) {
                        const halfMid = (hLanes === 3) ? 13 : 15;
                        ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
                        ctx.fillRect(x, midY - halfMid, TILE_SIZE, halfMid * 2);

                        ctx.fillStyle = '#ecc94b';
                        ctx.fillRect(x, midY - halfMid, TILE_SIZE, 2);
                        ctx.fillRect(x, midY + halfMid - 2, TILE_SIZE, 2);
                        for (let k = 6; k < TILE_SIZE; k += 24) {
                            ctx.fillRect(x + k, midY - halfMid + 3.5, 12, 1.8);
                            ctx.fillRect(x + k, midY + halfMid - 5.3, 12, 1.8);
                        }

                        if (c % 2 === 0) {
                            ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
                            ctx.font = 'bold 11px sans-serif';
                            ctx.textAlign = 'center';
                            ctx.fillText('↶', x + 38, midY - 2);
                            ctx.fillText('↷', x + 84, midY + 5);
                        }
                    } else {
                        ctx.fillStyle = '#ecc94b';
                        ctx.fillRect(x, midY - 3, TILE_SIZE, 2);
                        ctx.fillRect(x, midY + 1, TILE_SIZE, 2);
                    }

                    if (hLanes >= 4) {
                        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
                        for (let k = 8; k < TILE_SIZE; k += 24) {
                            ctx.fillRect(x + k, midY - 44, 12, 1.8);
                            ctx.fillRect(x + k, midY + 42.2, 12, 1.8);
                        }
                        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
                        ctx.fillRect(x, y - 5, TILE_SIZE, 1.2);
                        ctx.fillRect(x, y + TILE_SIZE + 3.8, TILE_SIZE, 1.2);
                    } else if (hLanes === 3) {
                        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
                        ctx.fillRect(x, y + 17, TILE_SIZE, 1.2);
                        ctx.fillRect(x, y + TILE_SIZE - 18.2, TILE_SIZE, 1.2);
                    }
                    if (hRoad && hRoad.hasBusLane && c % 2 === 1) {
                        ctx.save();
                        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
                        ctx.font = 'bold 6.5px sans-serif';
                        ctx.textAlign = 'center';
                        ctx.fillText('BUS ONLY', x + 60, y + 8);
                        ctx.fillText('BUS ONLY', x + 60, y + TILE_SIZE - 4);
                        ctx.restore();
                    }
                }
            }
        }

        // Diagonal Road Markings (Leary TWLTL, Holman Bus Lanes, Ballard Ave T-Stalls)
        for (let i = 0; i < diagRoads.length; i++) {
            const r = diagRoads[i];
            const x1_w = r.x1 * TILE_SIZE + TILE_SIZE / 2;
            const y1_w = r.y1 * TILE_SIZE + TILE_SIZE / 2;
            const x2_w = r.x2 * TILE_SIZE + TILE_SIZE / 2;
            const y2_w = r.y2 * TILE_SIZE + TILE_SIZE / 2;
            const dx = x2_w - x1_w;
            const dy = y2_w - y1_w;
            const len = Math.hypot(dx, dy) || 1;
            const ux = dx / len;
            const uy = dy / len;
            const nx = -uy;
            const ny = ux;

            if (r.type === 9) {
                if (r.hasBusLane) {
                    ctx.strokeStyle = 'rgba(185, 28, 28, 0.34)';
                    ctx.lineWidth = 16;
                    ctx.lineCap = 'butt';
                    ctx.beginPath();
                    for (const side of [-56, 56]) {
                        ctx.moveTo(x1_w + nx * side - cx, y1_w + ny * side - cy);
                        ctx.lineTo(x2_w + nx * side - cx, y2_w + ny * side - cy);
                    }
                    ctx.stroke();
                }
                ctx.strokeStyle = 'rgba(72, 187, 120, 0.35)';
                ctx.lineWidth = 11;
                ctx.lineCap = 'butt';
                ctx.beginPath();
                ctx.moveTo(x1_w + nx * 70 - cx, y1_w + ny * 70 - cy);
                ctx.lineTo(x2_w + nx * 70 - cx, y2_w + ny * 70 - cy);
                ctx.moveTo(x1_w - nx * 70 - cx, y1_w - ny * 70 - cy);
                ctx.lineTo(x2_w - nx * 70 - cx, y2_w - ny * 70 - cy);
                ctx.stroke();
            }
            ctx.lineCap = 'butt';

            if (r._dashSegments && r._dashSegments.length > 0) {
                for (let k = 0; k < r._dashSegments.length; k++) {
                    const seg = r._dashSegments[k];
                    const smx = seg.midX - cx;
                    const smy = seg.midY - cy;
                    if (smx < vMinX - 80 || smx > vMaxX + 80 || smy < vMinY - 80 || smy > vMaxY + 80) continue;

                    const sx1 = seg.x1 - cx;
                    const sy1 = seg.y1 - cy;
                    const sx2 = seg.x2 - cx;
                    const sy2 = seg.y2 - cy;

                    if (r.type === 9 && r.hasMiddleLane) {
                        ctx.strokeStyle = '#ecc94b';
                        ctx.lineWidth = 2;
                        ctx.beginPath();
                        for (const side of [-14, 14]) {
                            ctx.moveTo(sx1 + nx * side, sy1 + ny * side);
                            ctx.lineTo(sx2 + nx * side, sy2 + ny * side);
                        }
                        ctx.stroke();
                        if (seg.even) {
                            ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
                            ctx.lineWidth = 1.6;
                            ctx.beginPath();
                            for (const side of [-44, 44]) {
                                ctx.moveTo(sx1 + nx * side, sy1 + ny * side);
                                ctx.lineTo(sx2 + nx * side, sy2 + ny * side);
                            }
                            ctx.stroke();
                        }
                    } else if (r.type === 9 || r.isCollector) {
                        ctx.strokeStyle = r.type === 9 ? '#ecc94b' : '#d69e2e';
                        ctx.lineWidth = 2;
                        ctx.beginPath();
                        ctx.moveTo(sx1 + nx * 2, sy1 + ny * 2);
                        ctx.lineTo(sx2 + nx * 2, sy2 + ny * 2);
                        ctx.moveTo(sx1 - nx * 2, sy1 - ny * 2);
                        ctx.lineTo(sx2 - nx * 2, sy2 - ny * 2);
                        ctx.stroke();
                    }

                    if (r.parkingMarking === 'T_STALLS' || r.parkingMarking === 'WHITE_LINE') {
                        const pLineOffset = 29;
                        ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
                        ctx.lineWidth = 1.4;
                        ctx.beginPath();
                        for (const side of [-1, 1]) {
                            ctx.moveTo(sx1 + nx * side * pLineOffset, sy1 + ny * side * pLineOffset);
                            ctx.lineTo(sx2 + nx * side * pLineOffset, sy2 + ny * side * pLineOffset);
                            if (r.parkingMarking === 'T_STALLS' && seg.even) {
                                ctx.moveTo(sx1 + nx * side * pLineOffset, sy1 + ny * side * pLineOffset);
                                ctx.lineTo(sx1 + nx * side * (pLineOffset + 9), sy1 + ny * side * (pLineOffset + 9));
                            }
                        }
                        ctx.stroke();
                    }
                }
            }
        }

        // Static Potholes
        if (game.potholes && game.potholes.length > 0) {
            for (let i = 0; i < game.potholes.length; i++) {
                const p = game.potholes[i];
                const px = p.x - cx;
                const py = p.y - cy;
                if (px > vMinX - 40 && px < vMaxX + 40 && py > vMinY - 40 && py < vMaxY + 40) {
                    ctx.fillStyle = 'rgba(26, 32, 44, 0.9)';
                    ctx.beginPath();
                    ctx.ellipse(px, py, 15, 9, 0, 0, Math.PI * 2);
                    ctx.fill();

                    ctx.fillStyle = '#0a0f1d';
                    ctx.beginPath();
                    ctx.ellipse(px + 1, py + 1, 10, 6, 0, 0, Math.PI * 2);
                    ctx.fill();

                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.ellipse(px, py, 16, 10, 0, 0, Math.PI * 2);
                    ctx.stroke();
                }
            }
        }

        // Static Road Surface Micro-Details (Concrete Expansion Joints, Tar-Seal Cracks, Manholes, Storm Drains, Bike Symbols)
        for (let r = startR; r <= endR; r++) {
            const mapRow = game.map[r];
            if (!mapRow) continue;
            for (let c = startC; c <= endC; c++) {
                const tile = mapRow[c];
                if (tile !== 1 && tile !== 2 && tile !== 3 && tile !== 6 && tile !== 7) continue;
                const x = c * TILE_SIZE - cx;
                const y = r * TILE_SIZE - cy;
                const hSeed = (r * 31 + c * 17) % 100;
                const vRoad = game.getVertRoadAt(c, r);
                const hRoad = game.getHorizRoadAt(c, r);
                const isConcreteRoad =
                    ((tile === 1 || tile === 6) && vRoad?.surface === 'concrete') ||
                    ((tile === 2 || tile === 7) && hRoad?.surface === 'concrete');

                if (isConcreteRoad) {
                    ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
                    ctx.lineWidth = 1.0;
                    ctx.beginPath();
                    if (tile === 1 || tile === 6) {
                        const inset = (tile === 6) ? -16 : (vRoad?.isCollector || vRoad?.isBoulevard ? 5 : 15);
                        for (let jy = 30; jy < TILE_SIZE; jy += 30) {
                            ctx.moveTo(x + inset, y + jy);
                            ctx.lineTo(x + TILE_SIZE - inset, y + jy);
                        }
                        ctx.moveTo(x + TILE_SIZE * 0.35, y);
                        ctx.lineTo(x + TILE_SIZE * 0.35, y + TILE_SIZE);
                        ctx.moveTo(x + TILE_SIZE * 0.65, y);
                        ctx.lineTo(x + TILE_SIZE * 0.65, y + TILE_SIZE);
                    } else {
                        const inset = (tile === 7) ? -16 : (hRoad?.isCollector ? 5 : 15);
                        for (let jx = 30; jx < TILE_SIZE; jx += 30) {
                            ctx.moveTo(x + jx, y + inset);
                            ctx.lineTo(x + jx, y + TILE_SIZE - inset);
                        }
                        ctx.moveTo(x, y + TILE_SIZE * 0.35);
                        ctx.lineTo(x + TILE_SIZE, y + TILE_SIZE * 0.35);
                        ctx.moveTo(x, y + TILE_SIZE * 0.65);
                        ctx.lineTo(x + TILE_SIZE, y + TILE_SIZE * 0.65);
                    }
                    ctx.stroke();
                } else if (hSeed < 38) {
                    ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
                    ctx.lineWidth = 1.1;
                    ctx.beginPath();
                    const cx0 = x + 32 + (hSeed % 45);
                    const cy0 = y + 28 + ((hSeed * 3) % 50);
                    ctx.moveTo(cx0, cy0);
                    ctx.lineTo(cx0 + (hSeed % 2 === 0 ? 14 : -12), cy0 + 9);
                    ctx.lineTo(cx0 + (hSeed % 2 === 0 ? 22 : -19), cy0 + 4);
                    ctx.stroke();
                }

                // Cast-iron sewer manhole covers (static lid)
                if ((r * 7 + c * 13) % 4 === 0) {
                    const mx = x + TILE_SIZE * 0.5 + ((r % 2 === 0) ? 16 : -16);
                    const my = y + TILE_SIZE * 0.5 + ((c % 2 === 0) ? -14 : 14);
                    ctx.fillStyle = '#1e293b';
                    ctx.beginPath();
                    ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = '#475569';
                    ctx.lineWidth = 1;
                    ctx.stroke();
                    ctx.fillStyle = '#334155';
                    ctx.fillRect(mx - 3, my - 1, 6, 2);
                    ctx.fillRect(mx - 1, my - 3, 2, 6);
                }

                // Curbside storm drain grates
                if ((tile === 1 || tile === 6) && (r + c) % 3 === 0) {
                    const curbX = (tile === 6) ? x - 16 : x + 14;
                    ctx.fillStyle = '#0f172a';
                    ctx.fillRect(curbX, y + 48, 5, 12);
                    ctx.strokeStyle = '#475569';
                    ctx.lineWidth = 0.8;
                    ctx.strokeRect(curbX, y + 48, 5, 12);
                }

                // Painted white bicycle lane symbols on arterial protected bike lanes
                if (tile === 6 && r % 2 === 0) {
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
                    ctx.lineWidth = 1.1;
                    for (const bxOff of [x - 11, x + TILE_SIZE + 11]) {
                        const byOff = y + TILE_SIZE * 0.5;
                        ctx.beginPath();
                        ctx.arc(bxOff, byOff - 4, 2.2, 0, Math.PI * 2);
                        ctx.moveTo(bxOff, byOff - 1.5);
                        ctx.lineTo(bxOff, byOff + 2);
                        ctx.stroke();
                        ctx.beginPath();
                        ctx.arc(bxOff, byOff + 4, 2.2, 0, Math.PI * 2);
                        ctx.stroke();
                    }
                } else if (tile === 7 && c % 2 === 0) {
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
                    ctx.lineWidth = 1.1;
                    for (const byOff of [y - 11, y + TILE_SIZE + 11]) {
                        const bxOff = x + TILE_SIZE * 0.5;
                        ctx.beginPath();
                        ctx.arc(bxOff - 4, byOff, 2.2, 0, Math.PI * 2);
                        ctx.moveTo(bxOff - 1.5, byOff);
                        ctx.lineTo(bxOff + 2, byOff);
                        ctx.stroke();
                        ctx.beginPath();
                        ctx.arc(bxOff + 4, byOff, 2.2, 0, Math.PI * 2);
                        ctx.stroke();
                    }
                }

                // Static Curbside Parking Markings (T-Stalls, White Lines & Blue SDOT Kiosks)
                if (lod < 2 && (tile === 1 || tile === 2 || tile === 6 || tile === 7)) {
                    const inInter = (game._getTileInterFlags(c, r) & 2) !== 0;
                    if (!inInter) {
                        if (tile === 1 || tile === 6) {
                            const vLanes = (vRoad && vRoad.lanes) || (tile === 6 ? 4 : 2);
                            const pMark = vRoad?.parkingMarking || (vRoad?.isCollector ? 'WHITE_LINE' : 'UNMARKED');
                            if (!vRoad?.isBoulevard && !vRoad?.hasBusLane && vLanes < 4 && (pMark === 'T_STALLS' || pMark === 'WHITE_LINE')) {
                                const lineInset = (vLanes === 3) ? 5 : 23;
                                const leftLineX = x + lineInset;
                                const rightLineX = x + TILE_SIZE - lineInset;
                                ctx.strokeStyle = (pMark === 'T_STALLS') ? 'rgba(255, 255, 255, 0.52)' : 'rgba(255, 255, 255, 0.38)';
                                ctx.lineWidth = (pMark === 'T_STALLS') ? 1.5 : 1.2;
                                ctx.beginPath();
                                ctx.moveTo(leftLineX, y);
                                ctx.lineTo(leftLineX, y + TILE_SIZE);
                                ctx.moveTo(rightLineX, y);
                                ctx.lineTo(rightLineX, y + TILE_SIZE);
                                if (pMark === 'T_STALLS') {
                                    for (const tyOff of [14, 60, 106]) {
                                        ctx.moveTo(leftLineX - 8, y + tyOff);
                                        ctx.lineTo(leftLineX + 2, y + tyOff);
                                        ctx.moveTo(rightLineX - 2, y + tyOff);
                                        ctx.lineTo(rightLineX + 8, y + tyOff);
                                    }
                                }
                                ctx.stroke();

                                if (pMark === 'T_STALLS' && (r + c) % 2 === 0) {
                                    const kioskX = (vLanes === 3) ? (x - 19) : (x + 1);
                                    ctx.fillStyle = '#1e40af';
                                    ctx.fillRect(kioskX, y + 56, 3.5, 5);
                                    ctx.fillStyle = '#38bdf8';
                                    ctx.fillRect(kioskX + 0.5, y + 56.5, 2.5, 2);
                                }
                            }
                        } else if (tile === 2 || tile === 7) {
                            const hLanes = (hRoad && hRoad.lanes) || (tile === 7 ? 4 : 2);
                            const pMark = hRoad?.parkingMarking || (hRoad?.isCollector ? 'WHITE_LINE' : 'UNMARKED');
                            if (!hRoad?.hasBusLane && hLanes < 4 && (pMark === 'T_STALLS' || pMark === 'WHITE_LINE')) {
                                const lineInset = (hLanes === 3) ? 5 : 23;
                                const topLineY = y + lineInset;
                                const botLineY = y + TILE_SIZE - lineInset;
                                ctx.strokeStyle = (pMark === 'T_STALLS') ? 'rgba(255, 255, 255, 0.52)' : 'rgba(255, 255, 255, 0.38)';
                                ctx.lineWidth = (pMark === 'T_STALLS') ? 1.5 : 1.2;
                                ctx.beginPath();
                                ctx.moveTo(x, topLineY);
                                ctx.lineTo(x + TILE_SIZE, topLineY);
                                ctx.moveTo(x, botLineY);
                                ctx.lineTo(x + TILE_SIZE, botLineY);
                                if (pMark === 'T_STALLS') {
                                    for (const txOff of [14, 60, 106]) {
                                        ctx.moveTo(x + txOff, topLineY - 8);
                                        ctx.lineTo(x + txOff, topLineY + 2);
                                        ctx.moveTo(x + txOff, botLineY - 2);
                                        ctx.lineTo(x + txOff, botLineY + 8);
                                    }
                                }
                                ctx.stroke();

                                if (pMark === 'T_STALLS' && (r + c) % 2 === 1) {
                                    const kioskY = (hLanes === 3) ? (y - 19) : (y + 1);
                                    ctx.fillStyle = '#1e40af';
                                    ctx.fillRect(x + 56, kioskY, 5, 3.5);
                                    ctx.fillStyle = '#38bdf8';
                                    ctx.fillRect(x + 56.5, kioskY + 0.5, 2, 2.5);
                                }
                            }
                        }
                    }
                }
            }
        }

        // Static High-Contrast Seattle Street Names & 100-Block Asphalt Stencils
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (game.textGrid) {
            const tr0 = Math.max(0, startR - 1);
            const tr1 = Math.min(MAP_H - 1, endR + 1);
            const tc0 = Math.max(0, startC - 1);
            const tc1 = Math.min(MAP_W - 1, endC + 1);
            for (let r = tr0; r <= tr1; r++) {
                const tRow = game.textGrid[r];
                if (!tRow) continue;
                for (let c = tc0; c <= tc1; c++) {
                    const cell = tRow[c];
                    if (!cell) continue;
                    for (let k = 0; k < cell.length; k++) {
                        const t = cell[k];
                        if (lod >= 1 && !t.isArterial) continue;
                        const tx = t.x - cx;
                        const ty = t.y - cy;
                        if (tx > vMinX - 140 && tx < vMaxX + 140 && ty > vMinY - 140 && ty < vMaxY + 140) {
                            ctx.save();
                            ctx.translate(tx, ty);
                            if (t.vertical) ctx.rotate(-Math.PI / 2);
                            else if (t.diagonal) ctx.rotate(t.angle);

                            const fullStr = t.fullStr || t.text.toUpperCase();
                            ctx.font = t.isArterial ? '800 13px "Inter", sans-serif' : 'bold 11.5px "Inter", sans-serif';
                            if (t._cachedW === undefined) {
                                t._cachedW = ctx.measureText(fullStr).width;
                            }
                            const tw = t._cachedW;

                            ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
                            ctx.fillRect(-tw * 0.5 - 7, -8.5, tw + 14, 17);

                            ctx.fillStyle = t.isArterial
                                ? 'rgba(254, 240, 138, 0.78)'
                                : (t.isCollector ? 'rgba(248, 250, 252, 0.72)' : 'rgba(226, 232, 240, 0.64)');
                            ctx.fillText(fullStr, 0, 0.5);
                            ctx.restore();
                        }
                    }
                }
            }
        }
    },

    _buildChunk(game, chunkC, chunkR) {
        const pxSize = this.CHUNK_TILES * TILE_SIZE;
        const canvas = this._acquireCanvas(pxSize);
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, pxSize, pxSize);

        const c0 = chunkC * this.CHUNK_TILES;
        const r0 = chunkR * this.CHUNK_TILES;
        // Pad by 1 tile on all sides so wide arterial sidewalks, diagonal curbs & rotated lots have zero seams!
        const startC = Math.max(0, c0 - 1);
        const endC = Math.min(MAP_W - 1, c0 + this.CHUNK_TILES);
        const startR = Math.max(0, r0 - 1);
        const endR = Math.min(MAP_H - 1, r0 + this.CHUNK_TILES);

        const chunkCamX = c0 * TILE_SIZE;
        const chunkCamY = r0 * TILE_SIZE;

        // Temporarily override viewBounds & renderLod so every cached chunk bakes at FULL ultra detail
        const prevBounds = game.viewBounds;
        const prevLod = game.renderLod;
        game.viewBounds = { minX: -40, maxX: pxSize + 40, minY: -40, maxY: pxSize + 40 };
        game.renderLod = 0;

        try {
            const inters = this._collectIntersectionsForRange(game, startR, endR, startC, endC);
            const diagRoads = game.diagRoads || [];
            this.renderStaticWorldToCtx(
                game, ctx, chunkCamX, chunkCamY,
                startR, endR, startC, endC,
                0, pxSize, 0, pxSize,
                inters, diagRoads, 0
            );
        } finally {
            game.viewBounds = prevBounds;
            game.renderLod = prevLod;
        }

        return { canvas, chunkC, chunkR };
    },

    drawVisible(game, ctx, cx, cy, vMinX, vMaxX, vMinY, vMaxY) {
        if (!this.isSupported()) return false;

        const curRain = Boolean(game.isRainy);
        const curMapId = game._mapGenId || 0;
        if (this.rainState !== curRain || this.mapGenId !== curMapId) {
            this.invalidate(curMapId);
            this.rainState = curRain;
        }

        const pxSize = this.CHUNK_TILES * TILE_SIZE;
        const maxChunkC = Math.ceil(MAP_W / this.CHUNK_TILES) - 1;
        const maxChunkR = Math.ceil(MAP_H / this.CHUNK_TILES) - 1;

        const cc0 = Math.max(0, Math.floor((cx + vMinX) / pxSize));
        const cc1 = Math.min(maxChunkC, Math.floor((cx + vMaxX) / pxSize));
        const cr0 = Math.max(0, Math.floor((cy + vMinY) / pxSize));
        const cr1 = Math.min(maxChunkR, Math.floor((cy + vMaxY) / pxSize));

        for (let cr = cr0; cr <= cr1; cr++) {
            for (let cc = cc0; cc <= cc1; cc++) {
                const key = cc + ',' + cr;
                let entry = this.cache.get(key);
                if (entry) {
                    // Refresh LRU position
                    this.cache.delete(key);
                    this.cache.set(key, entry);
                } else {
                    entry = this._buildChunk(game, cc, cr);
                    this.cache.set(key, entry);
                    if (this.cache.size > this.MAX_CHUNKS) {
                        const oldestKey = this.cache.keys().next().value;
                        const evicted = this.cache.get(oldestKey);
                        this.cache.delete(oldestKey);
                        if (evicted && evicted.canvas && this.pool.length < this.MAX_CHUNKS) {
                            this.pool.push(evicted.canvas);
                        }
                    }
                }
                ctx.drawImage(entry.canvas, cc * pxSize - cx, cr * pxSize - cy);
            }
        }
        return true;
    }
};
