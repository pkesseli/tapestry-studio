/**
 * Application use cases over a project folder, free of any UI. The Electron main process, the command line and a
 * future remote client all call this layer (see doc/readme/architecture.md, "Client boundary").
 */
export * from './compose';
export * from './footage';
export * from './project-service';
export { parseTakeAction } from './shot-actions';
export type { TakeAction } from './shot-actions';
export * from './starter';
export * from './compose-media';
export * from './film';
export * from './versions';
export * from './voice-actions';
export * from './screen-tests';
export * from './star-actions';
export * from './imports';
