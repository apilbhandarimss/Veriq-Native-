#include <iostream>
#include <cstdlib>
#include <cstring>

// VULNERABILITY & LEAK 1: Memory leak on error path
char* process_request_payload(const char* raw_data, int length) {
    if (length <= 0) {
        return nullptr;
    }

    // Dynamic allocation without RAII wrapper
    char* buffer = (char*)malloc(length + 1024);
    if (!buffer) {
        return nullptr;
    }

    // Simulate reading header
    if (raw_data[0] == '\0') {
        // BUG: Returning directly without freeing buffer!
        std::cerr << "Malformed payload detected!\n";
        return nullptr; // Leaks (length + 1024) bytes on heap
    }

    memcpy(buffer, raw_data, length);
    buffer[length] = '\0';
    return buffer;
}

// VULNERABILITY 2: Potential dangling pointer / use after free
int main() {
    const char* bad_input = "";
    char* result = process_request_payload(bad_input, 128);

    if (result) {
        std::cout << "Processed: " << result << std::endl;
        free(result);
    }

    return 0;
}
