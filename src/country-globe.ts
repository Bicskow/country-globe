import * as THREE from 'three';
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls"
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import TWEEN from '@tweenjs/tween.js';
let ProgressBar = require('progressbar.js');

export default class CountryGlobe {
  private container: Element;
  private basePath: string;
  private scene: THREE.Scene;
  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();
  private objLoader: OBJLoader;
  private progressBar: any;
  private progressElement: HTMLDivElement = document.createElement("div");

  private radius: number = 5
  private orbitUpdate: boolean = false;
  private mouseX: number = 0;
  private mouseY: number = 0;
  private controls: OrbitControls;
  private highlightedCountry: string = "";
  private locator = document.createElement('canvas');
  private locatorTarget = "";

  private resolution = '10m'
  private countryObjects = [] as THREE.Object3D[];
  private countryData: any;
  private countryList: Promise<string[]>;

  private orbitCoords = new THREE.Spherical(75, Math.PI/2, 0);

  constructor(ct: Element, basePath = "") {
    this.objLoader = new OBJLoader();

    this.container = ct;
    this.basePath = basePath;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(10, this.container.clientWidth / this.container.clientHeight, 0.1, 1000);
    this.camera.position.setFromSpherical(this.orbitCoords);

    this.controls = new OrbitControls( this.camera, this.renderer.domElement );
    this.controls.enableDamping = false;
    this.controls.rotateSpeed = 0.5;
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 75.0;

    this.controls.addEventListener("change", () => {
      let zoom = this.controls.target.distanceTo( this.controls.object.position )
      this.controls.rotateSpeed = zoom/150.0;
      // Very small islands need a close-up. Keep the near plane in front
      // of the surface, then restore normal depth precision when zooming out.
      const altitude = zoom - this.radius;
      if (altitude < 0.5) this.controls.rotateSpeed *= altitude / 0.5;
      const near = Math.min(0.1, Math.max(0.0001, altitude / 4));
      if (this.camera.near !== near) {
        this.camera.near = near;
        this.camera.updateProjectionMatrix();
      }
    })

    this.controls.addEventListener('start', () => this.locator.remove());

    this.renderer.setClearColor('#050505');
    this.renderer.setSize(this.container.clientWidth , this.container.clientHeight);

    this.renderer.domElement.style.position = 'absolute';
    this.renderer.domElement.style.top = '0';
    this.renderer.domElement.style.left = '0';
    this.renderer.domElement.style.bottom = '0';
    this.renderer.domElement.style.right = '0';
    this.renderer.domElement.style.textAlign = 'center';

    this.container.appendChild(this.renderer.domElement);

    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);

    window.addEventListener('resize', () => {
      this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
      this.camera.aspect = this.container.clientWidth/this.container.clientHeight;
      //this.renderer.setSize(window.innerWidth, window.innerHeight);
      //this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
    });

    let globeGeometry = new THREE.SphereGeometry(this.radius - 0.01, 100, 100);

    let globeMaterial = new THREE.MeshPhongMaterial({color: 0x3471eb});
    let globeMesh = new THREE.Mesh(globeGeometry, globeMaterial);
    this.scene.add(globeMesh);

    const light = new THREE.PointLight(0xffffff, 1, 0, 2);
    light.position.set(1000, 5, 1500);
    this.camera.add(light);
    this.scene.add(this.camera);

    //this.container.addEventListener('mousemove', this.onMouseMove.bind(this) as any);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown.bind(this));
    //this.container.addEventListener('mouseup', this.onMouseUp.bind(this) as any);
    //this.container.addEventListener('DOMMouseScroll', this.onMouseWheel.bind(this) as any);
    this.container.addEventListener('keypress', this.onKeypres.bind(this) as any);

    this.createProgressBar();

    this.countryList = this.loadCountriesJson();
    this.render();
  }

  private createProgressBar(){
    this.progressElement.id = "progress";
    this.progressElement.style.zIndex = "1";
    this.progressElement.style.position = 'absolute';
    this.progressElement.style.top = (this.container.clientWidth/2).toString() + "px";
    this.progressElement.style.left = "25px";
    this.progressElement.style.textAlign = 'center';

    this.progressElement.style.height = "10px";
    this.progressElement.style.width = (this.container.clientWidth - 50).toString() + "px";
    this.container.clientWidth.toString() + "px"

    this.container.appendChild(this.progressElement);
    this.progressBar = new ProgressBar.Line(
      '#progress',
      {
        strokeWidth: 4,
        easing: 'easeInOut',
        duration: 0,
        color: '#FFEA82',
        trailColor: '#eee',
        trailWidth: 1,
        svgStyle: {width: '100%', height: '100%'},
        text: {
          style: {
            color: '#999',
            position: 'absolute',
            right: '0',
            top: '30px',
            padding: 0,
            margin: 0,
            transform: null
          },
          autoStyleContainer: false
        },
        from: {color: '#FFEA82'},
        to: {color: '#ED6A5A'},
        step: (state: any, bar:any) => {
          bar.setText(Math.round(bar.value() * 100) + ' %');
        }
      });
  }

  private addCountryOBJ(object: THREE.Object3D){
    object.name = (object as any).materialLibraries[0].replace("\.mtl", "");
    this.countryObjects.push(object);
    let country_material = new  THREE.MeshPhongMaterial( { color: this.countryData[object.name]['color']});
    object.traverse( function( child ) {
      if ( child instanceof THREE.Mesh ) {
          child.material = country_material;
      }
    });
    this.scene.add( object );
  }

  private addCountryBorderOBJ(object: THREE.Object3D){
    let color = 0x000000;
    let border_material = new THREE.LineBasicMaterial( { color: color, linewidth: 1} );
    object.traverse( function( child ) {
      if ( child instanceof THREE.Line ) {
          child.material = border_material;
      }
    });
    this.scene.add( object );
  }
  
  private loadCountryOBJ(objFile: string){
    return new Promise((resolve => {
      this.objLoader.load(objFile,
        this.addCountryOBJ.bind(this),
        (event: ProgressEvent) => {
          if(event.loaded == event.total){
            resolve(true);
          }
        })
    }))
  }

  private loadCountryBorderOBJ(objFile: string){
    this.objLoader.load(objFile, this.addCountryBorderOBJ.bind(this));
  }

  private loadCountriesJsonData(data: any){
    console.log("Loading country objs and borders countries data");
    this.countryData = data;

    let counter = 0;
    for (let coutry in data) {
      if(data[coutry][this.resolution]){
        this.loadCountryOBJ(`${this.basePath}/3dobj/${this.resolution}/${data[coutry]['fileName']}`)
        .then(() => 
          { 
            let bar = ++counter / Object.keys(data).length;
            this.progressBar.animate(bar);
            if(bar >= 1){
              this.progressElement.style.zIndex = "-1";
            }
          })
      } else {
        counter++;
      }
    }
  }

  private async loadCountriesJson() {
    const response = await fetch(this.basePath + "resources/countries.json");
    if (!response.ok) {
      throw new Error(`Failed to load countries (HTTP ${response.status})`);
    }
    const data = await response.json();
    this.loadCountriesJsonData(data);
    return Object.keys(data);
  }

  private render() {
    requestAnimationFrame(this.render.bind(this));
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    TWEEN.update();

    if(this.orbitUpdate){
      this.camera.position.setFromSpherical(this.orbitCoords);
    } else {
      this.orbitCoords.setFromVector3(this.camera.position);
    }
  }

  private getIntersections(){
    let sizeVec = new THREE.Vector2();
    this.renderer.getSize(sizeVec);
    let mouse = new THREE.Vector2();
    mouse.x = (this.mouseX / sizeVec.x) * 2 - 1;
    mouse.y = -(this.mouseY / sizeVec.y) * 2 + 1;
    this.raycaster.setFromCamera(mouse, this.camera);

    for(let object of this.countryObjects){
      for(let child of object.children){
        let intersects = this.raycaster.intersectObject(child);
        if (intersects.length != 0){
          return object;
        }
      }
    }
    return null;
  }

  private setObjectColor(obj: THREE.Object3D, colNum: number){
    if(obj != null){
      var select_material = new THREE.MeshPhongMaterial({ color: colNum });
      obj.traverse( function( child ) {
        if ( child instanceof THREE.Mesh ) {
          child.material = select_material;
        }
      });
    }
  }

  private onPointerDown(evt: PointerEvent) {
    evt.preventDefault();

    let viewportOffset = this.renderer.domElement.getBoundingClientRect();
    let top = viewportOffset.top;
    let left = viewportOffset.left;

    this.mouseX = evt.clientX  - left;
    this.mouseY = evt.clientY - top;

    let obj = this.getIntersections();
    if(obj != null){
      this.highlightCounty(obj.name)
    }
  }

  private onMouseMove(evt: MouseEvent) {
  }

  private onMouseUp(evt: MouseEvent) {
  }

  private onMouseWheel(event: WheelEvent) {
  }

  private onKeypres(event: KeyboardEvent){
    let key = String.fromCharCode(event.keyCode);
    console.log(key);
    if(key === 'n'){
      this.testAnimation();
    } else if(key === 'z'){
      console.log(this.orbitCoords.radius)
    }
  }

  // Capture the surrounding region once, without another WebGL context
  // or a second render pass on every frame.
  private showLocator() {
    const context = this.locator.getContext('2d');
    if (!context) return;
    const regional = new THREE.PerspectiveCamera(10, 1, 0.1, 100);
    regional.position.copy(this.camera.position).setLength(44);
    regional.lookAt(this.scene.position);
    this.renderer.render(this.scene, regional);

    this.locator.width = this.locator.height = 256;
    this.locator.style.cssText = 'position:absolute;top:3%;right:3%;width:23%;border:2px solid white;' +
      'border-radius:50%;box-shadow:0 1px 5px #0006;pointer-events:none';
    this.locator.setAttribute('aria-label', this.locatorTarget + ' in its surrounding region');
    context.drawImage(this.renderer.domElement, 0, 0, 256, 256);
    context.beginPath();
    context.arc(128, 128, 9, 0, 2 * Math.PI);
    context.fillStyle = '#cf0513';
    context.fill();
    context.lineWidth = 4;
    context.strokeStyle = '#fff';
    context.stroke();
    this.container.appendChild(this.locator);
    this.renderer.render(this.scene, this.camera);
  }

  private orbitUpdateDone(){
    this.camera.position.setFromSpherical(this.orbitCoords);
    this.orbitUpdate = false;
    if (this.locatorTarget && this.locatorTarget === this.highlightedCountry) {
      this.camera.lookAt(this.scene.position);
      this.showLocator();
    }
  }

  private degrees_to_radians(deg: number)
  {
    return deg * (Math.PI/180);
  }

  public getCountryList() {
    return this.countryList;
  }

  public async setOrbit(lat: number, lng: number, zoom: number){
    this.locator.remove();
    this.locatorTarget = "";
    this.controls.minDistance = 5.5;
    this.orbitUpdate = true;
    let sp2 = new THREE.Spherical(zoom, this.degrees_to_radians((lat * -1) + 90) , this.degrees_to_radians(lng + 90)); 
    let sp1 = new THREE.Spherical(75, (sp2.phi + this.orbitCoords.phi)/2, (sp2.theta + this.orbitCoords.theta)/2);
    TWEEN.removeAll();
    let camTween1 = new TWEEN.Tween(this.orbitCoords).to(sp1, 1000).easing(TWEEN.Easing.Quadratic.In);
    let camTween2 = new TWEEN.Tween(this.orbitCoords).to(sp2, 1000).easing(TWEEN.Easing.Quadratic.Out);
    camTween2.onComplete(this.orbitUpdateDone.bind(this));
    camTween1.chain(camTween2);
    camTween1.start();
  }

  public zoomToCountry(country: string){
    const data = this.countryData[country];
    this.setOrbit(data.lat, data.lng, data.zoom);
    if (data.locator) {
      this.locatorTarget = country;
      this.controls.minDistance = Math.min(5.5, data.zoom);
    }
  }

  public removeCountryHighlight(){
    this.locator.remove();
    if(this.highlightedCountry){
      for(let object of this.countryObjects){
        if(object.name === this.highlightedCountry){
          this.setObjectColor(object, this.countryData[this.highlightedCountry]['color']);
          this.highlightedCountry = "";
        }
      }
    }
  }

  private dispatchCountrySelected(country: string){
    let event = new CustomEvent('country_selected', { detail: country });
    this.container.dispatchEvent(event);
  }

  public highlightCounty(country: string){
    if(this.highlightedCountry === country){
      this.removeCountryHighlight();
      this.dispatchCountrySelected("");
      return;
    }
    this.removeCountryHighlight();

    for(let object of this.countryObjects){
      if(object.name === country){
        this.setObjectColor(object, 0xfcf0513);
        this.highlightedCountry = country;
        this.dispatchCountrySelected(this.highlightedCountry);
      }
    }
    console.log(this.highlightedCountry)
  }

  private testAnimation(){
    console.log("ANIMATION START")
    let keys = Object.keys(this.countryData);
    keys.sort();
    keys = keys.filter(key => this.countryData[key][this.resolution]);
    let country = keys[0];
    if(this.highlightedCountry === ""){
      country = keys[0];
    } else {
      for (let i = 0; i < keys.length; i++) {
        if(keys[i] === this.highlightedCountry){
          if(i + 1 < keys.length){
            country = keys[i+1];
          } else {
            country = keys[0];
          }
        }
      }
    }
    this.highlightCounty(country);
    this.zoomToCountry(country);
  }
}

module.exports = CountryGlobe;
