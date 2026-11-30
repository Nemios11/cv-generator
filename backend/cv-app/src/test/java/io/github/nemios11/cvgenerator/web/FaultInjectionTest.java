package io.github.nemios11.cvgenerator.web;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.nemios11.cvgenerator.me.MeController;
import io.github.nemios11.cvgenerator.security.SecurityConfig;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/** The drill switch: off by default, and when on it fails only the listed paths, after authentication. */
class FaultInjectionTest {

    @Nested
    @WebMvcTest(MeController.class)
    @Import({SecurityConfig.class, FaultInjectionConfig.class})
    class Off {

        @Autowired
        MockMvc mvc;

        @MockitoBean
        JwtDecoder jwtDecoder;

        @Test
        void endpointsAnswerNormally() throws Exception {
            mvc.perform(get("/api/me").with(jwt())).andExpect(status().isOk());
        }
    }

    @Nested
    @WebMvcTest(value = MeController.class, properties = "cv.fault-injection.paths=/api/me, /api/other")
    @Import({SecurityConfig.class, FaultInjectionConfig.class})
    class On {

        @Autowired
        MockMvc mvc;

        @MockitoBean
        JwtDecoder jwtDecoder;

        @Test
        void listedEndpointsAnswer500() throws Exception {
            mvc.perform(get("/api/me").with(jwt())).andExpect(status().isInternalServerError());
        }

        @Test
        void anonymousCallsAreStillRejectedFirst() throws Exception {
            mvc.perform(get("/api/me")).andExpect(status().isUnauthorized());
        }
    }
}
