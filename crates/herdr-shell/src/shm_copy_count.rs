//! Tiny, GPUI-free predicate shared by SHM accounting and its isolated test.
pub(crate) fn should_count_pixel_copy(cache_hit: bool, pixel_read_succeeded: bool) -> bool {
    !cache_hit && pixel_read_succeeded
}

#[cfg(test)]
mod tests {
    use super::should_count_pixel_copy;

    #[test]
    fn counts_only_successful_cache_miss_pixel_reads() {
        assert!(!should_count_pixel_copy(true, false)); // cache hit
        assert!(should_count_pixel_copy(false, true)); // bytes copied
        assert!(!should_count_pixel_copy(false, false)); // truncated/read failure
    }
}
