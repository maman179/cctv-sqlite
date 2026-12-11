document.querySelectorAll(".logoutBtn").forEach((button) => {
  button.addEventListener("click", async function (e) {
    e.preventDefault();

    const result = await Swal.fire({
      title: "Konfirmasi Logout",
      text: "Anda yakin ingin logout?",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Ya, Logout",
      cancelButtonText: "Batal",
    });

    if (result.isConfirmed) {
      try {
        const response = await fetch("/logout", {
          method: "POST",
        });

        const data = await response.json();

        if (data.success) {
          window.location.href = "/login";
        } else {
          Swal.fire("Gagal!", data.message, "error");
        }
      } catch (error) {
        console.error("Logout error:", error);

        Swal.fire("Error!", "Terjadi kesalahan saat logout.", "error");
      }
    }
  });
});
