import React from "react";
import {
    Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, FormControlLabel, IconButton, Stack, Switch, Typography,
} from "@mui/material";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import {
    RoomCleaningProfile, useMapSegmentTypePropertiesQuery, useRoomCleaningSettingsMutation, useRoomCleaningSettingsQuery,
    useSetSegmentTypeMutation,
} from "../../../api";
import RoomSettingsDialog from "./RoomSettingsDialog";

interface Props {
    names: Record<string, string>;
    types: Record<string, number | undefined>;
    room: string | null;
    onOpen: (id: string) => void;
    onClose: () => void;
    canEdit: boolean;
}

const RoomSettingsOverview = ({names, types, room, onOpen, onClose, canEdit}: Props) => {
    const [namesDraft, setNamesDraft] = React.useState<Record<string, string>>({});
    const [profileDraft, setProfileDraft] = React.useState<Record<string, RoomCleaningProfile>>({});
    const [typesDraft, setTypesDraft] = React.useState<Record<string, number>>({});
    const [orderDraft, setOrderDraft] = React.useState<string[]>();
    const [enabledDraft, setEnabledDraft] = React.useState<boolean>();
    const [baseRevision, setBaseRevision] = React.useState<string>();
    const dragging = React.useRef<string | null>(null);
    const [dropTarget, setDropTarget] = React.useState<string | null>(null);
    const list = React.useRef<HTMLOListElement>(null);

    const specs = useMapSegmentTypePropertiesQuery();
    const supportsProfiles = specs.data?.cleaningProfilesSupported === true;
    const ids = Object.keys(names);
    const settings = useRoomCleaningSettingsQuery(undefined, supportsProfiles && ids.length > 0);
    const selected = useRoomCleaningSettingsQuery(room ?? undefined, supportsProfiles && Boolean(room));
    const data = settings.data ?? selected.data;
    const save = useRoomCleaningSettingsMutation();
    const legacyType = useSetSegmentTypeMutation();
    const [savingTypes, setSavingTypes] = React.useState(false);
    const busy = save.isPending || savingTypes;
    const order = orderDraft ?? data?.order ?? ids;
    const dirty = new Set([...Object.keys(namesDraft), ...Object.keys(profileDraft), ...Object.keys(typesDraft)]);
    const hasDraft = dirty.size > 0 || orderDraft !== undefined || enabledDraft !== undefined;
    const stale = hasDraft && Boolean(data && baseRevision && baseRevision !== data.revision);
    const title = (id: string) => (namesDraft[id] ?? data?.names?.[id])?.trim() || (names[id] !== id && names[id]) || `Room ${id}`;
    const rememberRevision = () => {
        setBaseRevision(previous => (hasDraft ? previous : undefined) ?? data?.revision);
    };
    const reset = () => {
        setNamesDraft({});
        setProfileDraft({});
        setTypesDraft({});
        setOrderDraft(undefined);
        setEnabledDraft(undefined);
        setBaseRevision(undefined);
    };
    const move = (from: string, to: string) => {
        const index = order.indexOf(to);
        if (!data || from === to || index < 0 || !order.includes(from)) {
            return;
        }
        const next = order.filter(id => id !== from);
        next.splice(index, 0, from);
        rememberRevision();
        setOrderDraft(data.customOrder && next.every((id, position) => id === data.order[position]) ? undefined : next);
    };
    const roomAt = (x: number, y: number) => {
        const row = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-room-order-id]");
        return row && list.current?.contains(row) ? row.dataset.roomOrderId : undefined;
    };
    const publish = async () => {
        if (data) {
            save.mutate({
                action: "publish_room_settings", revision: baseRevision ?? data.revision, names: namesDraft, types: typesDraft,
                profiles: profileDraft, order: orderDraft, enabled: enabledDraft
            }, {onSuccess: reset, onError: () => void settings.refetch()});
        } else {
            setSavingTypes(true);
            try {
                for (const [id, type] of Object.entries(typesDraft)) {
                    await legacyType.mutateAsync({segment_id: id, type: type});
                    setTypesDraft(previous => {
                        const next = {...previous};
                        delete next[id];
                        return next;
                    });
                }
            } catch {
                // The mutation reports the error and the remaining room drafts stay available.
            } finally {
                setSavingTypes(false);
            }
        }
    };

    return (
        <>
            <Accordion disableGutters sx={{pointerEvents: "auto", width: {xs: "100%", sm: 350}, maxWidth: "100%"}}>
                <AccordionSummary expandIcon={<ExpandMoreIcon/>}>Cleaning order</AccordionSummary>
                <AccordionDetails sx={{pt: 0}}>
                    {data && <FormControlLabel label="Use room cleaning profiles" control={
                        <Switch checked={enabledDraft ?? data.enabled} disabled={busy} onChange={(_, checked) => {
                            rememberRevision();
                            setEnabledDraft(checked === data.enabled ? undefined : checked);
                        }}/>
                    }/>}
                    <Box component="ol" ref={list} sx={{m: 0, pl: 3, maxHeight: "min(32vh, 300px)", overflowY: "auto"}}>
                        {order.map((id, index) => (
                            <Box component="li" key={id} data-room-order-id={id}
                                sx={{bgcolor: dropTarget === id ? "action.selected" : undefined}}>
                                <Stack direction="row" alignItems="center">
                                    <Button size="small" color="inherit" onClick={() => onOpen(id)}
                                        sx={{justifyContent: "flex-start", flex: 1, minWidth: 0, textTransform: "none"}}>
                                        <Typography component="span" variant="body2" noWrap>{title(id)}</Typography>
                                        {dirty.has(id) && <Typography component="span" variant="caption" sx={{ml: 1}}>Edited</Typography>}
                                    </Button>
                                    <IconButton size="small" disabled={!data || busy || order.length < 2}
                                        aria-label={`Reorder ${title(id)}`} title="Drag or use arrow keys to reorder"
                                        sx={{cursor: "grab", touchAction: "none"}}
                                        onKeyDown={event => {
                                            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                                                event.preventDefault();
                                                const target = order[index + (event.key === "ArrowUp" ? -1 : 1)];
                                                if (target) {
                                                    move(id, target);
                                                }
                                            }
                                        }}
                                        onPointerDown={event => {
                                            if (event.button === 0) {
                                                dragging.current = id;
                                                event.currentTarget.setPointerCapture(event.pointerId);
                                            }
                                        }}
                                        onPointerMove={event => {
                                            if (dragging.current === id) {
                                                setDropTarget(roomAt(event.clientX, event.clientY) ?? null);
                                                const bounds = list.current?.getBoundingClientRect();
                                                if (bounds && event.clientY < bounds.top + 16) {
                                                    list.current?.scrollBy(0, -10);
                                                } else if (bounds && event.clientY > bounds.bottom - 16) {
                                                    list.current?.scrollBy(0, 10);
                                                }
                                            }
                                        }}
                                        onPointerUp={event => {
                                            const target = roomAt(event.clientX, event.clientY);
                                            if (dragging.current === id && target) {
                                                move(id, target);
                                            }
                                            dragging.current = null;
                                            setDropTarget(null);
                                        }}
                                        onLostPointerCapture={() => {
                                            dragging.current = null;
                                            setDropTarget(null);
                                        }}>
                                        <DragIndicatorIcon fontSize="small"/>
                                    </IconButton>
                                </Stack>
                            </Box>
                        ))}
                    </Box>
                    {data && !orderDraft && !data.customOrder && order.length > 1 &&
                        <Button size="small" disabled={busy} onClick={() => {
                            rememberRevision();
                            setOrderDraft(order);
                        }}>Use displayed order</Button>}
                </AccordionDetails>
            </Accordion>
            <Stack direction="row" spacing={1} alignItems="center" sx={{pointerEvents: "auto"}}>
                {hasDraft && <Button onClick={reset} disabled={busy} variant="outlined">Discard drafts</Button>}
                <Button variant="contained" disabled={!hasDraft || !canEdit || stale || busy || data?.pending}
                    onClick={() => void publish()}>{busy ? "Publishing…" : "Publish changes"}</Button>
            </Stack>
            {data?.pending && <Alert severity="info">Waiting for the robot to report the updated room settings.</Alert>}
            {data?.unconfirmed && <Alert severity="warning">The robot has not confirmed the published settings.</Alert>}
            {stale && <Alert severity="warning">Room settings have changed. Discard these drafts before editing the latest settings.</Alert>}
            {(save.isError || legacyType.isError) && <Alert severity="error">Publishing did not complete.</Alert>}
            {room && specs.data && <RoomSettingsDialog
                label={title(room)} name={namesDraft[room] ?? data?.names?.[room] ?? (names[room] === room ? "" : names[room] ?? "")}
                nameDisabled={!data}
                type={typesDraft[room] ?? types[room]} supportedTypes={specs.data.supportedTypes}
                profile={profileDraft[room] ?? selected.data?.profile} disabled={busy} onClose={onClose}
                onName={name => {
                    if (data) {
                        rememberRevision();
                        setNamesDraft(previous => {
                            const next = {...previous};
                            if (name.trim() === (data.names?.[room] ?? (names[room] === room ? "" : names[room] ?? ""))) {
                                delete next[room];
                            } else {
                                next[room] = name;
                            }
                            return next;
                        });
                    }
                }}
                onType={type => {
                    rememberRevision();
                    setTypesDraft(previous => {
                        const next = {...previous};
                        if (type === types[room]) {
                            delete next[room];
                        } else {
                            next[room] = type;
                        }
                        return next;
                    });
                }}
                onProfile={profile => {
                    const original = selected.data?.profile;
                    if (original) {
                        rememberRevision();
                        setProfileDraft(previous => {
                            const next = {...previous};
                            if ((Object.keys(profile) as Array<keyof RoomCleaningProfile>).some(key => profile[key] !== original[key])) {
                                next[room] = profile;
                            } else {
                                delete next[room];
                            }
                            return next;
                        });
                    }
                }}/>}
        </>
    );
};

export default RoomSettingsOverview;
