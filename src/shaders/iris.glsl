attribute float grain;
uniform vec2 uMouseView;
uniform float uMouseStrength;
uniform float time,phase,scale;
varying float vAlpha,vSquare;
varying vec3 vColor;
void main(){
 float r=length(position.xy);
 float t=smoothstep(0.,.76,phase-grain*.23);
 vec3 p=position;
 p+=(1.-t)*vec3(sin(grain*179.),cos(grain*39.),sin(grain*41.))*(.46+r*.5);
 p.xy+=.0014*smoothstep(.3,1.,r)*vec2(sin(time+grain*44.),cos(time*.8+grain*56.));
 // FocusFlow's local dispersion, fading out before the pupil.
 vec4 mv=modelViewMatrix*vec4(p,1.);
 vec2 delta=mv.xy-uMouseView;
 float d2=dot(delta,delta);
 float influence=exp(-d2/.018)*smoothstep(.21,.30,r)*uMouseStrength*t;
 vec2 dir=delta*inversesqrt(max(d2,.00000001));
 float swirl=(fract(grain*53.)-.5)*.55;
 vec2 flow=(dir+vec2(-dir.y,dir.x)*swirl)*inversesqrt(1.+swirl*swirl);
 mv.xy+=flow*influence*.052*(.5+grain);
 mv.z+=influence*.022;
 gl_Position=projectionMatrix*mv;
 gl_PointSize=max(1.,scale*(r<.21?5.:r<.95?4.4-grain*2.3:1.3+grain*1.6));
 vAlpha=t;vSquare=0.;vColor=mix(color,vec3(.53,.83,1.),influence*.5);
}
