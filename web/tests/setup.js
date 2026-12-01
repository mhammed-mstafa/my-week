// happy-dom has no canvas: the share painters only need the constructor to exist when their module loads.
if (typeof globalThis.Path2D === 'undefined') globalThis.Path2D = class Path2D {};
