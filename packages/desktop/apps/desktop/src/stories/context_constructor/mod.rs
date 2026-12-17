//! Context Constructor mockups: profile list, profile editor, condition editor, and chat context.

mod chat_context;
mod condition_editor;
mod data;
mod profile_editor;
mod profile_list;
mod shared;

use crate::stories::Story;

rune_register::register!(crate::stories::STORY_LIST: Story = [
    Story {
        path: "Context Constructor/Profile list",
        scene: |s| crate::stories::stage(s, profile_list::view),
        knobs: &[],
        keys: &[],
        variants: profile_list::VARIANTS,
    },
    Story {
        path: "Context Constructor/Profile editor",
        scene: |s| crate::stories::stage(s, profile_editor::view),
        knobs: &[],
        keys: &[],
        variants: profile_editor::VARIANTS,
    },
    Story {
        path: "Context Constructor/Condition editor",
        scene: |s| crate::stories::stage(s, condition_editor::view),
        knobs: &[],
        keys: &[],
        variants: condition_editor::VARIANTS,
    },
    Story {
        path: "Context Constructor/Chat context",
        scene: |s| crate::stories::stage(s, chat_context::view),
        knobs: &[],
        keys: &[],
        variants: chat_context::VARIANTS,
    },
]);
