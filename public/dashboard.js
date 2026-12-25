
const toast = document.getElementById("toast");
function notify(message){toast.textContent=message;toast.classList.add("show");clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>toast.classList.remove("show"),2300);}
function updateClock(){const now=new Date();document.getElementById("currentDate").textContent=now.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric",year:"numeric"})+"  |  "+now.toLocaleTimeString("en-US",{hour:"2-digit",minute:"2-digit"});}
async function init(){
  try{
    const response=await fetch("/api/me");if(!response.ok){location.href="/";return;}
    const data=await response.json();document.getElementById("adminName").textContent=data.user.name;document.getElementById("adminRole").textContent=data.user.role;
    const statsResponse=await fetch("/api/demo-data");if(!statsResponse.ok)throw new Error("Unable to load hospital data.");
    const {stats}=await statsResponse.json();
    document.querySelectorAll(".summary-card").forEach((card,index)=>{const item=stats[index];if(item){const title=card.querySelector("h3");if(title)title.textContent=item.metric;const number=card.querySelector(".main-number");if(number)number.textContent=item.value;const label=card.querySelector(".metric-label");if(label)label.textContent=item.detail;}});
  }catch(error){notify(error.message);}
  updateClock();setInterval(updateClock,30000);
}
document.getElementById("logout").addEventListener("click",async()=>{await fetch("/api/logout",{method:"POST"});location.href="/";});
document.querySelectorAll(".module[data-module]").forEach(button=>button.addEventListener("click",()=>{
  document.querySelectorAll(".module").forEach(item=>item.classList.remove("active"));button.classList.add("active");
  const name=button.dataset.module;if(name!=="Dashboard")notify(`${name} will be implemented in its development phase.`);
}));
document.querySelectorAll("[data-view]").forEach(link=>link.addEventListener("click",event=>{event.preventDefault();notify(`${link.dataset.view} will be implemented in its development phase.`);}));
document.getElementById("todayFilter").addEventListener("click",()=>notify("Showing today's demonstration overview."));
document.getElementById("chartPeriod").addEventListener("change",event=>notify(`Patient flow period: ${event.target.value}. Chart series are currently sample data.`));
const mobileMenu=document.getElementById("mobileMenu");if(mobileMenu){mobileMenu.addEventListener("click",()=>{const opened=document.getElementById("moduleNav").classList.toggle("mobile-open");mobileMenu.setAttribute("aria-expanded",String(opened));});}
init();

// Database-backed dashboard summary (DEMO dataset).
(async()=>{try{const r=await fetch("/api/dashboard/summary");if(!r.ok)return;const {summary,dataMode}=await r.json();const values=[summary.totalPatients,summary.appointments,summary.availableBeds,summary.bloodUnits,summary.activeAmbulances,summary.activeEmergencies];document.querySelectorAll(".summary-card .main-number").forEach((el,i)=>{if(values[i]!==undefined)el.textContent=values[i]});const tag=document.querySelector(".live");if(tag)tag.innerHTML="<i></i> "+dataMode+" ENVIRONMENT";}catch(e){console.error("Dashboard summary unavailable",e)} })();
const mobile=document.getElementById("mobileMenu");if(mobile)mobile.addEventListener("click",()=>document.getElementById("moduleNav")?.classList.toggle("mobile-open"));
