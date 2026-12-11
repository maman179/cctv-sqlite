document.addEventListener("DOMContentLoaded", () => {
  const scanButtons = document.querySelectorAll(".scanBtn");

  scanButtons.forEach((button) => {
    button.addEventListener("click", (e) => {
      e.preventDefault();

      // Mencegah klik berulang
      if (window.scanLoading) return;

      window.scanLoading = true;

      Swal.fire({
        title: "Scanning Camera...",
        html: `
                    <p>Sedang mencari perangkat ONVIF.</p>

                    <div class="spinner-border text-primary mt-2"
                         role="status">
                    </div>

                    <p class="text-muted mt-3">
                        Mohon tunggu proses scanning...
                    </p>
                `,
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
      });

      window.location.href = button.href;
    });
  });
});
