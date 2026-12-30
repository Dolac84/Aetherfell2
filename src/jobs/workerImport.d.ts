// Vite's inline worker import (`./x?worker&inline`): the worker's code bundled into the page, so play.html stays one file.
declare module '*?worker&inline' {
  const WorkerClass: new () => Worker;
  export default WorkerClass;
}
