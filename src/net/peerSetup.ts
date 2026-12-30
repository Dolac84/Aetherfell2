// PeerJS setup for co-op: signalling server choice, host codes, this browser's lasting friend id, plain words for network problems
import type { PeerOptions } from 'peerjs';

export const PREFIX = 'no-grave-but-the-road-';

/**
 * Signalling server. Defaults to the free public PeerJS cloud. `?peer=host:port` in the URL points
 * at a self-hosted PeerServer instead (handy for LAN parties or locked-down networks).
 */
export function peerOptions(): PeerOptions {
  const custom = new URLSearchParams(location.search).get('peer');
  if (!custom) return { debug: 0 };
  const [host, port] = custom.split(':');
  return { host: host || 'localhost', port: Number(port) || 9000, path: '/', secure: location.protocol === 'https:', debug: 0 };
}

export function makeCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)] ?? 'A';
  return s;
}

/** This browser's lasting co-op id, so a host keeps our character for us between sessions. */
export function friendId(): string {
  const KEY = 'no-grave-but-the-road.friendId';
  try {
    const have = localStorage.getItem(KEY);
    if (have && /^[a-z0-9]{8,32}$/.test(have)) return have;
    let id = '';
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 16; i++) id += chars[Math.floor(Math.random() * chars.length)] ?? 'a';
    localStorage.setItem(KEY, id);
    return id;
  } catch {
    return '';
  }
}

/** A PeerJS error type in plain words for the player. */
export function netProblem(type: string): string {
  switch (type) {
    case 'peer-unavailable':
      return 'No open game has that code. Check the code, and that your friend is hosting right now.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
      return 'Could not reach the meeting server. Check your internet, then try again.';
    case 'negotiation-failed':
      return 'Found your friend, but your two networks would not link up. Try again, or another network.';
    case 'browser-incompatible':
    case 'webrtc':
      return 'This browser cannot play co-op (no WebRTC).';
    default:
      return `Network problem (${type}). Try again.`;
  }
}

/**
 * Nothing new goes on a road while more than this (bytes) still waits to leave: a snapshot is skipped (the next one
 * replaces it) rather than queued, so a slow line never builds up seconds of old news.
 */
export const BACKLOG = 64 * 1024;
