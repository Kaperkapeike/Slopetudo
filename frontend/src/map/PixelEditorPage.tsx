import React from "react";
import {
    Alert, Box, Button, Checkbox, CircularProgress, Container, Dialog, DialogActions, DialogContent, DialogTitle, Divider,
    FormControlLabel, IconButton, List, MenuItem, Paper, Select, Stack, ToggleButton, Tooltip, Typography,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";
import BackHandOutlinedIcon from "@mui/icons-material/BackHandOutlined";
import CenterFocusStrongOutlinedIcon from "@mui/icons-material/CenterFocusStrongOutlined";
import BrushOutlinedIcon from "@mui/icons-material/BrushOutlined";
import CropSquareIcon from "@mui/icons-material/CropSquare";
import FormatColorFillIcon from "@mui/icons-material/FormatColorFill";
import HistoryIcon from "@mui/icons-material/History";
import HorizontalRuleIcon from "@mui/icons-material/HorizontalRule";
import LayersOutlinedIcon from "@mui/icons-material/LayersOutlined";
import RemoveIcon from "@mui/icons-material/Remove";
import AddIcon from "@mui/icons-material/Add";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import UndoIcon from "@mui/icons-material/Undo";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import {Link} from "react-router-dom";
import {useMutation, useQuery} from "@tanstack/react-query";
import {isAxiosError} from "axios";
import {Capability, valetudoAPI} from "../api";
import {useCapabilitiesSupported} from "../CapabilitiesProvider";
import SnapshotActions from "../options/SnapshotActions";
import {cleanRoom} from "./roomCleanup";

const WALL_COLOR = "#bccbce";
const EMPTY_COLOR = "#162125";
const SEGMENT_COLORS = [
    "#527f80", "#739d91", "#a48d62", "#688ca4", "#ad776b", "#8d7e9f",
    "#6c9eac", "#ab81a2", "#98a572", "#b0a980", "#658784", "#9d9db3"
];

type Mode = "brush" | "line" | "rect" | "fill" | "pan" | "cleanup";
type Point = {x: number, y: number};

const EDITOR_ROUTE = `/robot/capabilities/${Capability.MapPixelEdit}/png`;
const EDITOR_QUERY_KEY = ["map_pixel_edit_png"];

interface PngLayer {
    width: number;
    height: number;
    sha256: string;
    imageBase64: string;
    canUndo?: boolean;
}

interface PngEditResponse {
    applied: number;
    rejected: unknown[];
}

async function loadLayer() {
    const {data} = await valetudoAPI.get<PngLayer>(EDITOR_ROUTE);
    const png = Uint8Array.from(atob(data.imageBase64), character => character.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([png], {type: "image/png"}), {colorSpaceConversion: "none"});
    try {
        if (bitmap.width !== data.width || bitmap.height !== data.height) {
            throw new Error("Map image dimensions do not match");
        }
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext("2d");
        if (!context) {
            throw new Error("Canvas is unavailable");
        }
        context.drawImage(bitmap, 0, 0);
        const {data: rgba} = context.getImageData(0, 0, bitmap.width, bitmap.height);
        const pixels = new Uint8Array(bitmap.width * bitmap.height);
        for (let i = 0; i < pixels.length; i++) {
            pixels[i] = rgba[i * 4];
        }
        return {width: data.width, height: data.height, sha256: data.sha256, pixels: pixels, canUndo: data.canUndo};
    } finally {
        bitmap.close();
    }
}

const MODES: Array<{label: string, value: Mode, icon: React.ReactElement}> = [
    {label: "Pinsel", value: "brush", icon: <BrushOutlinedIcon/>},
    {label: "Linie", value: "line", icon: <HorizontalRuleIcon/>},
    {label: "Rechteck", value: "rect", icon: <CropSquareIcon/>},
    {label: "Fläche löschen", value: "fill", icon: <FormatColorFillIcon/>},
    {label: "Verschieben", value: "pan", icon: <BackHandOutlinedIcon/>},
];

const MODE_HINTS: Record<Mode, string> = {
    brush: "Über die Zellen ziehen, die du löschen möchtest.",
    line: "Entlang der zu löschenden Linie ziehen.",
    rect: "Ein Rechteck über die zu löschende Fläche ziehen.",
    fill: "Eine zusammenhängende Fläche antippen, um sie zu löschen.",
    pan: "Ziehen, um den Kartenausschnitt zu verschieben.",
    cleanup: "Wähle einen Raum, um kleine Wandreste und Vorsprünge zu löschen."
};

const BRUSH_SIZES = [1, 2, 3, 4, 5, 6, 7, 8];

function colorForMapByte(value: number): string {
    if (value & 0x80) {
        return WALL_COLOR;
    }
    const segmentId = value & 0x3f;
    return segmentId > 0 ? SEGMENT_COLORS[segmentId % SEGMENT_COLORS.length] : EMPTY_COLOR;
}

/**
 * Bresenham line between two points, including both endpoints.
 *
 * @param {Point} a start point
 * @param {Point} b end point
 * @returns {Point[]} all pixels on the line
 */
function linePixels(a: Point, b: Point): Point[] {
    const pixels: Point[] = [];
    let x0 = a.x;
    let y0 = a.y;
    const x1 = b.x;
    const y1 = b.y;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    pixels.push({x: x0, y: y0});
    while (x0 !== x1 || y0 !== y1) {
        const e2 = 2 * err;
        if (e2 > -dy) {
            err -= dy;
            x0 += sx;
        }
        if (e2 < dx) {
            err += dx;
            y0 += sy;
        }
        pixels.push({x: x0, y: y0});
    }
    return pixels;
}

/**
 * Rectangle between two corner points, either filled or as 1px outline.
 *
 * @param {Point} a first corner
 * @param {Point} b opposite corner
 * @param {boolean} filled true = filled area, false = 1px outline
 * @returns {Point[]} all pixels of the rectangle
 */
function rectPixels(a: Point, b: Point, filled: boolean): Point[] {
    const x0 = Math.min(a.x, b.x);
    const x1 = Math.max(a.x, b.x);
    const y0 = Math.min(a.y, b.y);
    const y1 = Math.max(a.y, b.y);
    const pixels: Point[] = [];
    for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
            if (filled || y === y0 || y === y1 || x === x0 || x === x1) {
                pixels.push({x: x, y: y});
            }
        }
    }
    return pixels;
}

function shapePixels(mode: Mode, a: Point, b: Point, filled: boolean): Point[] {
    return mode === "line" ? linePixels(a, b) : rectPixels(a, b, filled);
}

/**
 * Flood-fills the contiguous 4-connected region of equal effective bytes
 * around a seed pixel. Pending edits are respected when comparing bytes.
 * All coordinates are file coordinates (row 0 = bottom map row).
 *
 * @param {Uint8Array} raw original frame bytes
 * @param {number} width frame width
 * @param {number} height frame height
 * @param {Map<string, Point>} pending currently pending edits
 * @param {Point} seed start pixel in file coordinates
 * @returns {Point[]} all pixels of the region in file coordinates
 */
function floodRegion(raw: Uint8Array, width: number, height: number, pending: Map<string, Point>, seed: Point): Point[] {
    const effective = (x: number, y: number): number => {
        const erased = pending.has(x + "," + y);
        const idx = y * width + x;
        return erased ? 0 : raw[idx];
    };
    const target = effective(seed.x, seed.y);
    const visited = new Uint8Array(width * height);
    const region: Point[] = [];
    const queue: Point[] = [seed];
    visited[seed.y * width + seed.x] = 1;
    while (queue.length > 0) {
        const p = queue.pop()!;
        region.push(p);
        const neighbors = [
            {x: p.x + 1, y: p.y}, {x: p.x - 1, y: p.y},
            {x: p.x, y: p.y + 1}, {x: p.x, y: p.y - 1}
        ];
        for (const n of neighbors) {
            if (n.x < 0 || n.y < 0 || n.x >= width || n.y >= height) {
                continue;
            }
            const ni = n.y * width + n.x;
            if (visited[ni] === 1 || effective(n.x, n.y) !== target) {
                continue;
            }
            visited[ni] = 1;
            queue.push(n);
        }
    }
    return region;
}

const PixelEditorPage = (): React.ReactElement => {
    const {data: frame, isPending, isError, isFetching, refetch} = useQuery({
        queryKey: EDITOR_QUERY_KEY,
        queryFn: loadLayer,
        staleTime: Infinity,
    });
    const [snapshotsSupported] = useCapabilitiesSupported(Capability.MapSnapshot);
    const mutation = useMutation({
        mutationFn: async (draft: {baseSha256: string, edits: Array<Point & {value: 0}>}) => {
            const {data} = await valetudoAPI.put<PngEditResponse>(EDITOR_ROUTE, draft);
            return data;
        },
    });
    const undoMutation = useMutation({
        mutationFn: async (baseSha256: string) => {
            await valetudoAPI.put(`${EDITOR_ROUTE}/undo`, {baseSha256: baseSha256});
        },
        onSuccess: async () => {
            mutation.reset();
            setRestorePending(false);
            await refetch();
        },
    });
    const busy = mutation.isPending || undoMutation.isPending || isFetching;
    const canvasRef = React.useRef<HTMLCanvasElement>(null);
    const overlayRef = React.useRef<HTMLCanvasElement>(null);
    const viewportRef = React.useRef<HTMLDivElement>(null);
    const gesture = React.useRef<{id: number, last: Point, pan?: Point} | null>(null);
    const [mode, setMode] = React.useState<Mode>("rect");
    const [fillRect, setFillRect] = React.useState(true);
    const [brushSize, setBrushSize] = React.useState(2);
    const [edits, setEdits] = React.useState<Map<string, Point>>(new Map());
    const [shape, setShape] = React.useState<{start: Point, end: Point} | null>(null);
    const [viewport, setViewport] = React.useState({width: 360, height: 360});
    const [zoom, setZoom] = React.useState(1);
    const [showOriginal, setShowOriginal] = React.useState(false);
    const [showSnapshots, setShowSnapshots] = React.useState(false);
    const [restorePending, setRestorePending] = React.useState(false);
    const [baseSha256, setBaseSha256] = React.useState<string | null>(null);
    const [cleanupRoom, setCleanupRoom] = React.useState<number | null>(null);
    const [cleanupCount, setCleanupCount] = React.useState<number | null>(null);

    const raw = frame?.pixels;
    const fit = frame ? Math.max(0.25, Math.min(
        (viewport.width - 36) / frame.width,
        (viewport.height - 36) / frame.height,
        5
    )) : 1;
    const mapWidth = Math.round((frame?.width ?? 0) * fit * zoom);
    const mapHeight = Math.round((frame?.height ?? 0) * fit * zoom);

    React.useEffect(() => {
        const element = viewportRef.current;
        if (!element || !frame) {
            return;
        }
        const observer = new ResizeObserver(([entry]) => {
            setViewport({width: entry.contentRect.width, height: entry.contentRect.height});
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, [frame]);

    React.useLayoutEffect(() => {
        const element = viewportRef.current;
        if (element) {
            element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2;
            element.scrollTop = (element.scrollHeight - element.clientHeight) / 2;
        }
    }, [mapWidth, mapHeight]);

    // The browser draws the original raster once. Draft updates only repaint its overlay.
    React.useEffect(() => {
        const context = canvasRef.current?.getContext("2d");
        if (!context || !frame || !raw) {
            return;
        }
        const palette = Array.from({length: 256}, (_, value) => parseInt(colorForMapByte(value).slice(1), 16));
        const image = context.createImageData(frame.width, frame.height);
        for (let i = 0; i < raw.length; i++) {
            const offset = ((frame.height - 1 - Math.floor(i / frame.width)) * frame.width + i % frame.width) * 4;
            const color = palette[raw[i]];
            image.data[offset] = color >> 16;
            image.data[offset + 1] = color >> 8 & 255;
            image.data[offset + 2] = color & 255;
            image.data[offset + 3] = 255;
        }
        context.putImageData(image, 0, 0);
    }, [frame, raw]);

    React.useEffect(() => {
        const context = overlayRef.current?.getContext("2d");
        if (!context || !frame || !raw) {
            return;
        }
        context.clearRect(0, 0, frame.width, frame.height);
        if (showOriginal) {
            return;
        }
        if (mode === "cleanup" && cleanupRoom !== null) {
            const effective = raw.slice();
            edits.forEach(edit => {
                effective[edit.y * frame.width + edit.x] = 0;
            });
            const getPixel = (x: number, y: number) => effective[y * frame.width + x];
            context.fillStyle = "rgba(255, 216, 112, 0.85)";
            for (let y = 0; y < frame.height; y++) {
                for (let x = 0; x < frame.width; x++) {
                    if (getPixel(x, y) === cleanupRoom &&
                        (x === 0 || y === 0 || x + 1 === frame.width || y + 1 === frame.height ||
                            getPixel(x - 1, y) !== cleanupRoom || getPixel(x + 1, y) !== cleanupRoom ||
                            getPixel(x, y - 1) !== cleanupRoom || getPixel(x, y + 1) !== cleanupRoom)) {
                        context.fillRect(x, frame.height - 1 - y, 1, 1);
                    }
                }
            }
        }
        context.fillStyle = "#70d5c6";
        const markErased = ({x, y}: Point) => context.fillRect(x, frame.height - 1 - y, 1, 1);
        edits.forEach(markErased);
        if (shape && (mode === "line" || mode === "rect")) {
            shapePixels(mode, shape.start, shape.end, fillRect).forEach(({x, y}) => {
                if (raw[y * frame.width + x] !== 0) {
                    markErased({x: x, y: y});
                }
            });
        }
    }, [frame, raw, edits, shape, mode, fillRect, showOriginal, cleanupRoom]);

    const getCoords = (event: React.PointerEvent<HTMLCanvasElement>): Point => {
        const rect = event.currentTarget.getBoundingClientRect();
        const width = frame?.width ?? 1;
        const height = frame?.height ?? 1;
        const column = Math.floor((event.clientX - rect.left) / rect.width * width);
        const row = Math.floor((event.clientY - rect.top) / rect.height * height);
        return {
            x: Math.max(0, Math.min(width - 1, column)),
            y: height - 1 - Math.max(0, Math.min(height - 1, row)),
        };
    };

    const applyPoints = (points: Point[]) => {
        if (!frame || !raw) {
            return;
        }
        setEdits(previous => {
            const next = new Map(previous);
            for (const {x, y} of points) {
                if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) {
                    continue;
                }
                if (raw[y * frame.width + x] !== 0) {
                    next.set(x + "," + y, {x: x, y: y});
                }
            }
            return next;
        });
    };

    const brushStroke = (start: Point, end: Point) => {
        const footprint = Math.floor((brushSize - 1) / 2);
        applyPoints(linePixels(start, end).flatMap(point => rectPixels(
            {x: point.x - footprint, y: point.y - footprint},
            {x: point.x - footprint + brushSize - 1, y: point.y - footprint + brushSize - 1},
            true
        )));
    };

    const rememberBase = () => {
        if (edits.size === 0 && frame) {
            setBaseSha256(frame.sha256);
        }
    };

    const clearDraft = () => {
        setEdits(new Map());
        setShowOriginal(false);
        setBaseSha256(null);
        setCleanupCount(null);
    };

    const setEditorMode = (value: Mode) => {
        setMode(value);
        setShape(null);
        setShowOriginal(false);
        setCleanupCount(null);
    };

    const applyCleanup = () => {
        if (!frame || !raw || cleanupRoom === null) {
            return;
        }
        const effective = raw.slice();
        edits.forEach(edit => {
            effective[edit.y * frame.width + edit.x] = 0;
        });
        const changes = cleanRoom(effective, frame.width, frame.height, cleanupRoom);
        setCleanupCount(changes.length);
        if (changes.length > 0) {
            rememberBase();
            setShowOriginal(false);
            applyPoints(changes);
        }
    };

    const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
        if (!frame || !raw || busy || gesture.current || (event.button !== 0 && event.button !== 1)) {
            return;
        }
        const point = getCoords(event);
        if (mode === "pan" || event.button === 1) {
            event.currentTarget.setPointerCapture(event.pointerId);
            gesture.current = {id: event.pointerId, last: point, pan: {x: event.clientX, y: event.clientY}};
            return;
        }
        if (showOriginal) {
            return;
        }
        if (mode === "cleanup") {
            const value = edits.has(point.x + "," + point.y) ? 0 : raw[point.y * frame.width + point.x];
            setCleanupRoom(value > 0 && value <= 63 ? value : null);
            setCleanupCount(null);
        } else if (mode === "fill") {
            if (raw[point.y * frame.width + point.x] !== 0 && !edits.has(point.x + "," + point.y)) {
                rememberBase();
                applyPoints(floodRegion(raw, frame.width, frame.height, edits, point));
            }
        } else {
            rememberBase();
            event.currentTarget.setPointerCapture(event.pointerId);
            gesture.current = {id: event.pointerId, last: point};
            if (mode === "brush") {
                brushStroke(point, point);
            } else {
                setShape({start: point, end: point});
            }
        }
    };

    const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
        const active = gesture.current;
        if (active?.id !== event.pointerId) {
            return;
        }
        if (active.pan) {
            viewportRef.current?.scrollBy(active.pan.x - event.clientX, active.pan.y - event.clientY);
            active.pan = {x: event.clientX, y: event.clientY};
            return;
        }
        const point = getCoords(event);
        if (point.x === active.last.x && point.y === active.last.y) {
            return;
        }
        if (mode === "brush") {
            brushStroke(active.last, point);
        } else {
            setShape(current => current && {...current, end: point});
        }
        active.last = point;
    };

    const endPointer = (event: React.PointerEvent<HTMLCanvasElement>, commit: boolean) => {
        if (gesture.current?.id !== event.pointerId) {
            return;
        }
        if (commit && shape && (mode === "line" || mode === "rect")) {
            applyPoints(shapePixels(mode, shape.start, getCoords(event), fillRect));
        }
        gesture.current = null;
        setShape(null);
    };

    const save = () => {
        if (edits.size > 0 && baseSha256) {
            setRestorePending(false);
            undoMutation.reset();
            mutation.mutate({
                baseSha256: baseSha256,
                edits: Array.from(edits.values(), point => ({...point, value: 0})),
            }, {
                onSuccess: result => {
                    if (result.rejected.length === 0) {
                        clearDraft();
                        void refetch();
                    }
                },
            });
        }
    };

    const hasDraft = edits.size > 0;
    const canvasStyle: React.CSSProperties = {
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        imageRendering: "pixelated",
    };

    return (
        <Container maxWidth="xl" sx={{py: {xs: 2, sm: 3}}}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1.5} mb={2.5}>
                <Stack direction="row" alignItems="center" spacing={1.25}>
                    <IconButton component={Link} to="/options/map_management" aria-label="Zur Kartenverwaltung" size="small">
                        <ArrowBackIcon/>
                    </IconButton>
                    <Typography component="h1" variant="h5" fontWeight={650}>Karte bearbeiten</Typography>
                </Stack>
                {snapshotsSupported && (
                    <Button startIcon={<HistoryIcon/>} variant="outlined" disabled={hasDraft || busy}
                        onClick={() => setShowSnapshots(true)}>
                        Kartenstände
                    </Button>
                )}
            </Stack>
            {isPending && <Stack alignItems="center" py={8}><CircularProgress aria-label="Karte wird geladen"/></Stack>}
            {!isPending && (isError || !frame) && (
                <Alert severity="error" action={<Button onClick={() => refetch()}>Erneut laden</Button>}>
                    Die Karte konnte nicht geladen werden.
                </Alert>
            )}
            {frame && !isError && (
                <Box sx={{display: "grid", gap: 2, alignItems: "start", gridTemplateColumns: {xs: "1fr", md: "minmax(0, 1fr) 302px"}}}>
                    <Paper variant="outlined" sx={{overflow: "hidden", borderRadius: 3}}>
                        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} px={1.75} py={1.25}>
                            <Stack direction="row" alignItems="center" spacing={1}>
                                <LayersOutlinedIcon fontSize="small" color="action"/>
                                <Typography variant="subtitle2">Kartenfläche</Typography>
                            </Stack>
                            <Button size="small" startIcon={<VisibilityOutlinedIcon/>} aria-pressed={showOriginal}
                                variant={showOriginal ? "contained" : "text"} disabled={!hasDraft}
                                onClick={() => setShowOriginal(!showOriginal)}>
                                Original
                            </Button>
                        </Stack>
                        <Box ref={viewportRef} sx={{
                            position: "relative",
                            height: {xs: 340, sm: 480, lg: "clamp(480px, 67vh, 680px)"},
                            overflow: "auto",
                            bgcolor: "#10191c",
                            backgroundImage: "radial-gradient(#253438 0.75px, transparent 0.75px)",
                            backgroundSize: "16px 16px",
                        }}>
                            <Box sx={{
                                display: "grid", placeItems: "center", p: 2,
                                width: Math.max(mapWidth + 32, viewport.width),
                                minHeight: Math.max(mapHeight + 32, viewport.height),
                            }}>
                                <Box sx={{position: "relative", width: mapWidth, height: mapHeight, boxShadow: "0 0 0 1px #334347, 0 12px 30px #07101380"}}>
                                    <canvas ref={canvasRef} width={frame.width} height={frame.height} style={canvasStyle} aria-hidden="true"/>
                                    <canvas ref={overlayRef} width={frame.width} height={frame.height}
                                        aria-label="Bearbeitbare Kartenfläche"
                                        style={{...canvasStyle, touchAction: "none", cursor: mode === "pan" ? "grab" : "crosshair"}}
                                        onPointerDown={onPointerDown} onPointerMove={onPointerMove}
                                        onPointerUp={event => endPointer(event, true)}
                                        onPointerCancel={event => endPointer(event, false)}
                                        onLostPointerCapture={event => endPointer(event, false)}/>
                                </Box>
                            </Box>
                        </Box>
                        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" px={1.25} py={0.75} gap={0.5}>
                            <Stack direction="row" alignItems="center" gap={0.25}>
                                <Tooltip title="Verkleinern">
                                    <span><IconButton size="small" aria-label="Verkleinern" disabled={zoom <= 0.75}
                                        onClick={() => setZoom(value => Math.max(0.75, value / 1.25))}><RemoveIcon fontSize="small"/></IconButton></span>
                                </Tooltip>
                                <Typography variant="caption" minWidth={40} textAlign="center">{Math.round(zoom * 100)} %</Typography>
                                <Tooltip title="Vergrößern">
                                    <span><IconButton size="small" aria-label="Vergrößern" disabled={zoom >= 4}
                                        onClick={() => setZoom(value => Math.min(4, value * 1.25))}><AddIcon fontSize="small"/></IconButton></span>
                                </Tooltip>
                                <Tooltip title="Karte einpassen">
                                    <IconButton size="small" aria-label="Karte einpassen" onClick={() => {
                                        setZoom(1);
                                        viewportRef.current?.scrollTo(0, 0);
                                    }}><CenterFocusStrongOutlinedIcon fontSize="small"/></IconButton>
                                </Tooltip>
                            </Stack>
                            <Typography variant="caption" color="text.secondary">
                                {showOriginal ? "Originalansicht" : hasDraft ? "Türkis markiert deine Änderungen" : `${frame.width} × ${frame.height} Zellen`}
                            </Typography>
                        </Stack>
                    </Paper>

                    <Paper variant="outlined" sx={{borderRadius: 3}}>
                        <Stack p={2} spacing={2}>
                            <Typography component="h2" variant="h6" fontSize="1.05rem">Werkzeuge</Typography>
                            <Box sx={{display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 0.75}}>
                                {MODES.map(entry => (
                                    <ToggleButton key={entry.value} value={entry.value} selected={mode === entry.value}
                                        onChange={() => setEditorMode(entry.value)} color="primary" size="small"
                                        sx={{flexDirection: "column", gap: 0.5, py: 0.95, px: 0.25, textTransform: "none", fontSize: "0.68rem", lineHeight: 1.2}}>
                                        {entry.icon}
                                        {entry.label}
                                    </ToggleButton>
                                ))}
                            </Box>
                            <ToggleButton value="cleanup" selected={mode === "cleanup"} color="primary" size="small"
                                onChange={() => setEditorMode("cleanup")}
                                sx={{justifyContent: "flex-start", gap: 1, textTransform: "none", px: 1}}>
                                <AutoFixHighIcon fontSize="small"/>
                                Raum glätten
                            </ToggleButton>
                            <Typography variant="caption" color="text.secondary">{MODE_HINTS[mode]}</Typography>
                            {mode === "cleanup" && (
                                <Stack spacing={1}>
                                    {cleanupRoom !== null && <Typography variant="subtitle2">Raum {cleanupRoom}</Typography>}
                                    <Button size="small" variant="outlined" disabled={cleanupRoom === null || busy}
                                        onClick={applyCleanup}>Wandreste löschen</Button>
                                    {cleanupCount !== null && (
                                        <Typography color="text.secondary" variant="caption" role="status">
                                            {cleanupCount === 0 ? "Keine kleinen Wandreste gefunden." :
                                                `${cleanupCount} Wandzellen zum Löschen markiert`}
                                        </Typography>
                                    )}
                                </Stack>
                            )}
                            {mode === "brush" && (
                                <Stack direction="row" alignItems="center" justifyContent="space-between">
                                    <Typography variant="body2">Pinselgröße</Typography>
                                    <Select size="small" value={brushSize} inputProps={{"aria-label": "Pinselgröße"}}
                                        onChange={event => setBrushSize(Number(event.target.value))}>
                                        {BRUSH_SIZES.map(size => <MenuItem key={size} value={size}>{size} × {size}</MenuItem>)}
                                    </Select>
                                </Stack>
                            )}
                            {mode === "rect" && <FormControlLabel control={<Checkbox size="small" checked={fillRect}
                                onChange={event => setFillRect(event.target.checked)}/>} label="Ganzes Rechteck löschen"/>}
                            <Divider/>
                            <Typography variant="subtitle2" aria-live="polite">
                                {hasDraft ? `${edits.size} ${edits.size === 1 ? "geänderte Zelle" : "geänderte Zellen"}` : "Keine Änderungen"}
                            </Typography>
                            <Button variant="outlined" startIcon={<UndoIcon/>} disabled={!frame.canUndo || hasDraft || busy}
                                onClick={() => undoMutation.mutate(frame.sha256)}>Letzte Speicherung rückgängig</Button>
                            <Button variant="contained" startIcon={<SaveOutlinedIcon/>} disabled={!hasDraft || busy}
                                onClick={save}>{mutation.isPending ? "Wird gespeichert…" : "Änderungen speichern"}</Button>
                            {hasDraft && (
                                <Button size="small" color="inherit" disabled={mutation.isPending} onClick={() => {
                                    clearDraft();
                                    mutation.reset();
                                    void refetch();
                                }}>Verwerfen</Button>
                            )}
                            {mutation.isError && <Alert severity="error">
                                {isAxiosError(mutation.error) && mutation.error.response?.status === 409 ?
                                    "Der Kartenstand wurde inzwischen geändert. Dein Entwurf ist noch sichtbar." :
                                    "Speichern fehlgeschlagen. Dein Entwurf ist erhalten."}
                            </Alert>}
                            {mutation.data && mutation.data.rejected.length > 0 && (
                                <Alert severity="warning">Ein Teil der Änderungen wurde abgelehnt.</Alert>
                            )}
                            {mutation.isSuccess && !hasDraft && <Alert severity="success">Kartendatei gespeichert. Das Einlesen am Sauger steht aus.</Alert>}
                            {undoMutation.isSuccess && <Alert severity="success">Letzte Speicherung rückgängig gemacht. Das Einlesen am Sauger steht aus.</Alert>}
                            {undoMutation.isError && <Alert severity="error">
                                {isAxiosError(undoMutation.error) && undoMutation.error.response?.status === 409 ?
                                    "Der Kartenstand wurde inzwischen geändert. Rückgängig ist für diese Speicherung nicht mehr möglich." :
                                    "Die letzte Speicherung konnte nicht rückgängig gemacht werden."}
                            </Alert>}
                            {restorePending && <Alert severity="info">Kartenstand zurückgeschrieben. Bestätigung am Sauger steht aus.</Alert>}
                        </Stack>
                    </Paper>
                </Box>
            )}
            <Dialog open={showSnapshots} onClose={() => setShowSnapshots(false)} maxWidth="sm" fullWidth>
                <DialogTitle>Kartenstände</DialogTitle>
                <DialogContent dividers>
                    <List disablePadding>
                        <SnapshotActions editor onRestoreSuccess={() => {
                            mutation.reset();
                            undoMutation.reset();
                            setRestorePending(true);
                            setShowSnapshots(false);
                            void refetch();
                        }}/>
                    </List>
                </DialogContent>
                <DialogActions><Button onClick={() => setShowSnapshots(false)}>Schließen</Button></DialogActions>
            </Dialog>
        </Container>
    );
};

export default PixelEditorPage;
