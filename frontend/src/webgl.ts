type Point = {x:number;y:number;z:number;r:number;color:string;alpha:number};
const VERTEX = `
attribute vec3 point;
attribute vec4 color;
attribute float size;
varying vec4 ink;
void main() {
  gl_Position = vec4(point, 1.0);
  gl_PointSize = size;
  ink = color;
}`;
const FRAGMENT = `
precision mediump float;
varying vec4 ink;
void main() {
  float distance = length(gl_PointCoord - vec2(0.5));
  if (distance > 0.5) discard;
  gl_FragColor = vec4(ink.rgb, ink.a * (1.0 - smoothstep(0.38, 0.5, distance)));
}`;

type Resources = {gl:WebGLRenderingContext;program:WebGLProgram;buffer:WebGLBuffer};
const contexts=new WeakMap<HTMLCanvasElement,Resources|null>();
function compile(gl:WebGLRenderingContext,kind:number,code:string){
  const shader=gl.createShader(kind);
  if(!shader)return null;
  gl.shaderSource(shader,code);gl.compileShader(shader);
  return gl.getShaderParameter(shader,gl.COMPILE_STATUS)?shader:null;
}
function initialize(canvas:HTMLCanvasElement):Resources|null{
  const gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:false});
  if(!gl)return null;
  const vertex=compile(gl,gl.VERTEX_SHADER,VERTEX),fragment=compile(gl,gl.FRAGMENT_SHADER,FRAGMENT);
  const program=gl.createProgram(),buffer=gl.createBuffer();
  if(!vertex||!fragment||!program||!buffer)return null;
  gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
  gl.deleteShader(vertex);gl.deleteShader(fragment);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
  canvas.addEventListener('webglcontextrestored',()=>contexts.delete(canvas));
  return {gl,program,buffer};
}
export function drawNodes(canvas:HTMLCanvasElement|null,points:Point[],width:number,height:number,ratio:number){
  if(!canvas)return false;
  if(!contexts.has(canvas))contexts.set(canvas,initialize(canvas));
  const resources=contexts.get(canvas);
  if(!resources||resources.gl.isContextLost())return false;
  const {gl,program,buffer}=resources;
  if(canvas.width!==width*ratio)canvas.width=width*ratio;
  if(canvas.height!==height*ratio)canvas.height=height*ratio;
  gl.viewport(0,0,canvas.width,canvas.height);
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  const rows=new Float32Array(points.length*8);
  points.forEach((p,i)=>{
    const color=parseInt(p.color.slice(1),16);
    rows.set([2*p.x/width-1,1-2*p.y/height,Math.max(-1,Math.min(1,-p.z/4)),
      (color>>16)/255,((color>>8)&255)/255,(color&255)/255,p.alpha,Math.max(1,p.r*ratio*2)],i*8);
  });
  gl.bufferData(gl.ARRAY_BUFFER,rows,gl.DYNAMIC_DRAW);
  ([['point',3,0],['color',4,12],['size',1,28]] as const).forEach(([name,size,offset])=>{
    const location=gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,size,gl.FLOAT,false,32,offset);
  });
  gl.drawArrays(gl.POINTS,0,points.length);
  return true;
}
