let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => (input += chunk));
process.stdin.on("end", () => {
    const { currentStatus } = JSON.parse(input);
    const nextStatus =
        currentStatus.name === "draft"
            ? "submitted"
            : currentStatus.name === "submitted"
              ? "published"
              : currentStatus.name;
    const report =
        nextStatus === currentStatus.name
            ? `No transition configured for status "${currentStatus.name}".`
            : `Status advanced from "${currentStatus.name}" to "${nextStatus}".`;

    process.stdout.write(JSON.stringify({ nextStatus, report }));
});
