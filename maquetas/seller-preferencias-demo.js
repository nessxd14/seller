(() => {
  const key = 'seller-maquetas.preferencias';
  const defaultCompany = {name:'Cation',nit:'',city:'Trinidad',address:'',phone:'',email:'',footer:''};
  function read() {
    try {
      const value = JSON.parse(sessionStorage.getItem(key));
      return {company:{...defaultCompany,...value?.company},ticketWidth:value?.ticketWidth === '58' ? '58' : '80'};
    } catch {
      return {company:{...defaultCompany},ticketWidth:'80'};
    }
  }
  function save(update) {
    try {
      sessionStorage.setItem(key,JSON.stringify({...read(),...update}));
      return true;
    } catch { return false; }
  }
  const title = (company) => [company.name,company.city].filter(Boolean).join(' · ');
  function mountTicketFormat(select,ticket,narrowValue = '58') {
    const update = () => ticket.classList.toggle('narrow',select.value === narrowValue);
    if (read().ticketWidth === '58') select.value = narrowValue;
    select.addEventListener('change',update);
    update();
  }
  window.SellerSettingsDemo = {read,save,title,mountTicketFormat};
})();
