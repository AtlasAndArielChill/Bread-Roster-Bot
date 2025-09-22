// index.js

// Import necessary classes from discord.js and @napi-rs/canvas
const { Client, GatewayIntentBits, AttachmentBuilder } = require("discord.js");
const { createCanvas, loadImage } = require("@napi-rs/canvas");
const express = require("express");

// Load environment variables from the .env file
require("dotenv").config();

// --- Express app setup ---
const app = express();
const PORT = process.env.PORT || 3000;

app.get("/", (req, res) => {
    res.send("Bot is running!");
});

app.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
});

// --- Discord Bot Setup ---
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
    ],
});

// --- Configuration Variables ---
const ROSTER_CHANNEL_ID = "1419608299975999518";
const ROLES_TO_TRACK = ["1389957676758470706", "1390280633418383421"];

// --- Bot Events ---
client.once("ready", () => {
    console.log(`Logged in as ${client.user.tag}!`);
    generateAndPostRoster();
});

client.on("guildMemberUpdate", async (oldMember, newMember) => {
    try {
        const oldRoles = oldMember.roles.cache.map((r) => r.id);
        const newRoles = newMember.roles.cache.map((r) => r.id);
        const hasChanged =
            oldRoles.length !== newRoles.length ||
            oldRoles.some((r) => !newRoles.includes(r)) ||
            newRoles.some((r) => !oldRoles.includes(r));

        if (hasChanged) {
            const relevantChange = ROLES_TO_TRACK.some(
                (roleId) =>
                    newRoles.includes(roleId) || oldRoles.includes(roleId),
            );
            if (relevantChange) {
                console.log(
                    `Roles for ${newMember.user.tag} changed. Updating roster...`,
                );
                await generateAndPostRoster();
            }
        }
    } catch (error) {
        console.error("Error in guildMemberUpdate event:", error);
    }
});

client.login(process.env.DISCORD_TOKEN);

// --- Roster Generation Function ---
async function generateAndPostRoster() {
    try {
        const guild = client.guilds.cache.first();
        if (!guild) return console.error("Guild not found.");

        await guild.members.fetch();

        const membersByRole = new Map();
        const roleNames = new Map();
        for (const roleId of ROLES_TO_TRACK) {
            const role = await guild.roles.fetch(roleId);
            if (role) {
                const membersWithRole = guild.members.cache.filter((member) =>
                    member.roles.cache.has(roleId),
                );
                membersByRole.set(roleId, [...membersWithRole.values()]);
                roleNames.set(roleId, role.name);
            }
        }

        const canvasWidth = 900;
        const memberHeight = 110;
        const padding = 25;
        const titleHeight = 50;
        let canvasHeight = 0;

        for (const roleId of ROLES_TO_TRACK) {
            const members = membersByRole.get(roleId);
            if (members && members.length > 0) {
                canvasHeight += titleHeight + padding * 2;
                canvasHeight += members.length * (memberHeight + padding);
            }
        }
        canvasHeight += padding;

        const canvas = createCanvas(canvasWidth, canvasHeight);
        const context = canvas.getContext("2d");

        context.fillStyle = "#12121c";
        context.fillRect(0, 0, canvasWidth, canvasHeight);

        let currentY = padding;

        for (const roleId of ROLES_TO_TRACK) {
            const members = membersByRole.get(roleId);
            if (members && members.length > 0) {
                context.strokeStyle = "#00f7ff";
                context.lineWidth = 3;
                context.shadowColor = "#00f7ff";
                context.shadowBlur = 10;
                context.strokeRect(
                    padding,
                    currentY - 10,
                    canvasWidth - padding * 2,
                    titleHeight +
                        members.length * (memberHeight + padding) +
                        padding +
                        10,
                );

                context.fillStyle = "#e8f3ff";
                context.font = 'bold 36px "Roboto", "sans-serif"';
                context.fillText(
                    roleNames.get(roleId).toUpperCase(),
                    padding * 2,
                    currentY + titleHeight,
                );
                currentY += titleHeight + padding;

                for (let i = 0; i < members.length; i++) {
                    const member = members[i];
                    const yPos = currentY + i * (memberHeight + padding);
                    const avatarSize = memberHeight - 20;

                    context.beginPath();
                    context.arc(
                        padding + avatarSize / 2 + 10,
                        yPos + avatarSize / 2,
                        avatarSize / 2 + 5,
                        0,
                        Math.PI * 2,
                        false,
                    );
                    context.fillStyle = "rgba(0, 247, 255, 0.1)";
                    context.fill();

                    const avatarURL = member.user.displayAvatarURL({
                        extension: "png",
                    });
                    const avatar = await loadImage(avatarURL);
                    context.save();
                    context.beginPath();
                    context.arc(
                        padding + avatarSize / 2 + 10,
                        yPos + avatarSize / 2,
                        avatarSize / 2,
                        0,
                        Math.PI * 2,
                        false,
                    );
                    context.closePath();
                    context.clip();
                    context.drawImage(
                        avatar,
                        padding + 10,
                        yPos,
                        avatarSize,
                        avatarSize,
                    );
                    context.restore();

                    context.shadowBlur = 0;
                    context.fillStyle = "#e8f3ff";
                    context.font = '28px "Roboto", "sans-serif"';
                    context.fillText(
                        member.displayName,
                        padding * 2 + avatarSize,
                        yPos + 40,
                    );
                    context.font = '20px "Roboto", "sans-serif"';
                    context.fillStyle = "#a8c0d1";
                    context.fillText(
                        member.user.tag,
                        padding * 2 + avatarSize,
                        yPos + 70,
                    );
                }
                currentY += members.length * (memberHeight + padding);
            }
        }

        const buffer = canvas.toBuffer("image/png");
        const channel = await client.channels.fetch(ROSTER_CHANNEL_ID);
        if (!channel) return console.error("Roster channel not found.");

        const messages = await channel.messages.fetch({ limit: 10 });
        const lastBotMessage = messages.find(
            (msg) => msg.author.id === client.user.id,
        );

        const newAttachment = new AttachmentBuilder(buffer, {
            name: "roster.png",
        });
        if (lastBotMessage) {
            await lastBotMessage.edit({ files: [newAttachment] });
            console.log("Roster updated successfully.");
        } else {
            await channel.send({ files: [newAttachment] });
            console.log("Roster posted for the first time.");
        }
    } catch (error) {
        console.error("Error generating or posting roster:", error);
    }
}
