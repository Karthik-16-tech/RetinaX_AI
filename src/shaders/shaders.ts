export const silverParticle = /* glsl */ `
uniform float time, spread, scalePx, finish, compact, hover;
uniform vec2 cursor;
varying vec3 tint;
varying float glow;
void silverParticle(vec3 p,vec3 n,vec3 albedo,float t,float highlight){
  vec3 v=normalize(normalMatrix*n);
  vec3 randomAxis=vec3(sin(seed*73.),cos(seed*51.),sin(seed*107.));
  float wave=time*.67+seed*6.283+p.y*1.6+p.z;
  float edge=1.-abs(v.z);
  // Keep settled grains anchored to the sampled surface, including silhouettes.
  float breath=(1.-compact)*(.0016*sin(wave)+.0009*cos(wave*1.7));
  p+=n*(.001+breath);
  float transit=sin(t*3.141593);
  p+=transit*(.078*randomAxis+.115*vec3(sin(wave),cos(wave),0.));
  p+=spread*(.12*randomAxis+.20*n+.12*p);
  vec4 view=modelViewMatrix*vec4(p,1.);
  vec4 clip=projectionMatrix*view;
  vec2 delta=clip.xy/clip.w-cursor;
  float nearMouse=hover*(1.-smoothstep(0.,.23,length(delta)));
  view.xy+=nearMouse*delta*.035;
  gl_Position=projectionMatrix*view;
  gl_PointSize=clamp(scalePx*(.63+.38*fract(seed*37.))*(1.+.035*nearMouse)*19.5/-view.z,1.,9.);
  float key=max(0.,dot(v,normalize(vec3(.6,.92,.15))));
  float rim=pow(edge,3.)*.19;
  tint=(vec3(.12,.16,.235)+albedo*.31)*( .71+key*1.24)+rim+fract(seed*33.)*.044;
  if(finish==1.)tint*=1.25;
  if(finish==2.)tint=mix(tint,vec3(.74,.77,.82),.5);
  if(finish==3.)tint+=vec3(.42*rim);
  glow=highlight*.54+nearMouse*.085;
}
`;
export const vertex = /* glsl */ `
attribute vec3 origin, previousNormal, previousColor;
attribute float seed, part;
uniform float phase, selected;
${silverParticle}
void main(){
  float t=smoothstep(0.,1.,phase);
  vec3 p=mix(origin,position,t);
  vec3 n=normalize(mix(previousNormal,normal,t)+.0001);
  vec3 albedo=mix(previousColor,color,t);
  silverParticle(p,n,albedo,t,1.-step(.4,abs(selected-part)));
  if(part==5.) tint=vec3(.78,.86,1.);
  if(part==4.) gl_PointSize*=1.45;
  if(part==1.) {
    gl_PointSize*=.5;
    if(seed>.23 && length(p.xy)<.57) gl_Position=vec4(2.,2.,2.,1.);
  }
  if(part==0.) gl_PointSize*=1.42;
  if(part==2.) tint=vec3(.046,.112,.22)+albedo*.84;
  if(part==3. && p.z<.74 && length(p.xy)<.23) tint=vec3(.012,.032,.064);
  if(length(p)<.01) gl_Position=vec4(2.,2.,2.,1.);
}`;
export const fragment = /* glsl */ `
varying vec3 tint;
varying float glow;
void main(){
 vec2 uv=gl_PointCoord*2.-1.;
 float d=dot(uv,uv);
 if(d>1.) discard;
 vec3 n=vec3(uv.x,-uv.y,sqrt(1.-d));
 float l=max(0.,dot(n,normalize(vec3(.34,.82,.55))));
 vec3 c=tint*(.78+.37*l)+.235*pow(l,12.)+vec3(.42,.76,1.)*glow;
 gl_FragColor=vec4(c,1.);
}`;

export const chamber = /* glsl */ `
varying vec2 st;
uniform float time,theme,lightLevel;
uniform vec2 size;
float hash(vec2 v){
 vec3 p=fract(vec3(v.xyx)*.1031); p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float clouds(vec2 p){
 float h=0.,a=.5;
 for(int i=0;i<5;i++){h+=noise(p)*a;p=mat2(1.65,1.21,-1.21,1.65)*p+11.;a*=.51;}
 return h;
}
void main(){
 vec2 p=vec2((st.x-.5)*size.x/size.y,st.y);
 float h=clouds(p*3.+vec2(.025*time,.013*time));
 float mist=clouds(p*6.+h*.9-vec2(.025*time,.006*time));
 float center=exp(-2.8*p.x*p.x);
 vec3 base=mix(vec3(.33,.39,.48),vec3(.72,.775,.86),p.y*center);
 base+=(h-.46)*.205+(mist-.5)*.105;
 base+=.22*exp(-length((p-vec2(.12,1.04))*vec2(2.,2.8))*2.4);
 base+=vec3(.105,.125,.15)*smoothstep(.38,.78,mist)*exp(-14.*abs(p.y-.32));
 if(theme>0.5){
  float ridge=.37+.33*clouds(vec2(p.x*3.,2.));
  base=mix(base,vec3(.45,.54,.66)+mist*.15,(1.-smoothstep(ridge-.055,ridge+.015,p.y))*.62);
  if(theme>1.5)base+=.16*exp(-55.*abs(p.y-ridge))*mist;
 }
 float arc=abs(length(vec2(p.x*.66,p.y-1.44))-.535);
 base+=vec3(.84,.91,1.)*(.53*exp(-arc*235.)+.09*exp(-arc*27.));
 base+=.12*exp(-abs(p.y-.278)*24.)*center;
 base+=.027*(hash(gl_FragCoord.xy)-.5);
 // Lift the chamber shadows towards pearl grey while retaining the halo.
 float daylight=smoothstep(.57,1.,lightLevel);
 base=mix(base,vec3(.97,.98,1.),daylight*.339*(1.-smoothstep(.68,.98,base.g)));
 gl_FragColor=vec4(base*lightLevel,1.);
}`;

export const floorShader = /* glsl */ `
varying vec3 wp;
varying float elevation;
uniform vec4 rim;
uniform float time,lightLevel;
float gleam(float x,float width){return exp(-abs(x)/width);}
void main(){
 float r=length(wp.xz);
 vec2 d=wp.xz/max(r,.001);
 float a=atan(d.x,d.y)+.045*sin(time*.36);
 float key=pow(max(0.,cos(a-.66)),120.);
 float strip=pow(max(0.,cos(a+1.97)),14.);
 float soft=pow(max(0.,cos(a-.73)),16.);
 float glint=key+.65*strip+.16*soft;
 float grain=fract(sin(floor(r*780.)*.734)*4632.);
 float bloom=gleam(r-3.06,.088)*(.13+.78*strip)+gleam(r-1.30,.13)*(.035+.28*key);
 float brush=.017*(grain-.5)+.014*sin(5.*a+sin(r*8.))+.019*sin(11.*a);
 float light=.01+brush+.12*soft+.15*strip+.042*cos(3.*a);
 light-=.13*gleam(r-1.32,.16)+.065*gleam(r-1.97,.036);
 if(rim.x>0. && rim.x<1.4){
   // Dark reflected silhouette on the satin cap and a narrow polished bevel.
   light=.008+brush+.16*soft+.17*strip-.155*exp(-1.6*r*r);
   if(elevation<.166)light=-.075+.29*glint+.035*cos(4.*a);
   light+=gleam(r-1.267,.014)*(.12+.88*glint)*smoothstep(.146,.174,elevation);
 }else{
   light+=bloom+gleam(r-1.999,.012)*(.095+.33*glint);
   light+=gleam(r-3.045,.045)*(.085+.63*strip);
   light-=.085*gleam(r-3.105,.027);
 }
 vec3 col=vec3(.382,.443,.548)+light*vec3(.92,.98,1.08);
 if(rim.x>0.){
   float lip=rim.y-elevation;
   float arc=.5+.5*cos(a-rim.z);
   float sweep=pow(arc,7.);
   float energy=.16+smoothstep(.0,.145,rim.w)*.84;
   float edge=gleam(rim.x-r-.009,.012);
   float wall=smoothstep(.003,.016,lip);
   vec3 silver=vec3(.78,.9,1.);
   col+=silver*(.045+.38*sweep*energy)*edge;
   col+=silver*.14*sweep*energy*gleam(rim.x-r,.19);
   vec3 side=vec3(.265,.322,.414)+.065*glint+silver*(.13+.58*sweep)*energy*exp(-max(lip,0.)*4.);
   col=mix(col,side,wall);
 }
 col=mix(col,vec3(.65,.703,.799),smoothstep(3.25,8.5,r)*.74);
 float daylight=smoothstep(.57,1.,lightLevel);
 col=mix(col,vec3(.94,.96,1.),daylight*mix(.139,.231,smoothstep(3.1,6.,r))*(1.-smoothstep(.68,.98,col.g)));
 gl_FragColor=vec4(col*lightLevel,1.-smoothstep(5.,9.8,r));
}`;
